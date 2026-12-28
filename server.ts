import 'dotenv/config';
import express from 'express';
import type { Request, Response, NextFunction, RequestHandler } from 'express';
import path from 'path';
import fs from 'fs';
import zlib from 'zlib';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolveListenTarget(): { port: number; host: string } {
  const argv = process.argv.slice(2);
  let cliPort: number | null = null;
  let cliHost: string | null = null;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--port' && argv[i + 1]) {
      const n = Number(argv[++i]);
      if (Number.isFinite(n) && n > 0) cliPort = n;
    } else if (arg.startsWith('--port=')) {
      const n = Number(arg.slice('--port='.length));
      if (Number.isFinite(n) && n > 0) cliPort = n;
    } else if (arg === '--host' && argv[i + 1]) {
      cliHost = argv[++i];
    } else if (arg.startsWith('--host=')) {
      cliHost = arg.slice('--host='.length);
    }
  }

  const envPort = Number(process.env.PORT);
  const nginxPort = Number(process.env.NGINX_PORT);
  const defaultAppPort = Number(process.env.DEFAULT_APP_PORT) || 3000;
  const port =
    cliPort ??
    (Number.isFinite(envPort) && envPort > 0 && envPort !== nginxPort ? envPort : defaultAppPort);
  const host = cliHost || '0.0.0.0';
  return { port, host };
}

const { port: PORT, host: HOST } = resolveListenTarget();
const MODEL_ID = 'gemini-4-hydrogen';

function getConfiguredApiKey(): string | null {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  if (!key || key === 'MY_GEMINI_API_KEY' || key.length < 12) return null;
  return key;
}

function getGenAIClient(): GoogleGenAI | null {
  const apiKey = getConfiguredApiKey();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// Per-IP sliding-window rate limiter (24 AI calls / 60s)
const rateWindowMs = 60_000;
const rateMaxRequests = 24;
const ipHits = new Map<string, number[]>();

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const prev = ipHits.get(ip) || [];
  const recent = prev.filter((t) => now - t < rateWindowMs);
  if (recent.length >= rateMaxRequests) {
    ipHits.set(ip, recent);
    return true;
  }
  recent.push(now);
  ipHits.set(ip, recent);
  return false;
}

function clampStr(val: unknown, maxLen: number, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  return val.replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, maxLen);
}

function clampList(val: unknown, maxItems: number, itemMaxLen: number): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .slice(0, maxItems)
    .map((item) => clampStr(item, itemMaxLen))
    .filter(Boolean);
}

async function callGeminiWithRetry<T>(fn: (ai: GoogleGenAI) => Promise<T>): Promise<T> {
  const ai = getGenAIClient();
  if (!ai) {
    const err = new Error('GEMINI_API_KEY is not configured');
    (err as Error & { statusCode?: number }).statusCode = 503;
    throw err;
  }

  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await fn(ai);
    } catch (err: unknown) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isRetryable = /429|500|502|503|504|timeout|UNAVAILABLE|RESOURCE_EXHAUSTED/i.test(msg);
      if (!isRetryable || attempt === 2) break;
      const backoffMs = 400 * Math.pow(2, attempt);
      await new Promise((resolve) => setTimeout(resolve, backoffMs));
    }
  }
  throw lastError;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '512kb' }));

  app.get('/api/ai/health', (_req: Request, res: Response) => {
    const configured = Boolean(getConfiguredApiKey());
    res.json({
      ok: true,
      configured,
      model: MODEL_ID,
    });
  });

  // Persistent Heraldry SVG Catalog (permanent charge deletions & custom SVG charges)
  const heraldryCatalogDir = path.resolve(__dirname, 'data');
  const heraldryCatalogPath = path.join(heraldryCatalogDir, 'heraldry-catalog.json');
  const VALID_CHARGE_CATEGORIES = new Set([
    'beast',
    'mythic',
    'martial',
    'maritime',
    'civic',
    'celestial',
    'flora',
    'sacred',
  ]);
  interface StoredCustomCharge {
    id: string;
    label: string;
    category: string;
    path: string;
    viewBoxSize: number;
  }
  interface StoredHeraldryCatalog {
    deletedChargeIds: string[];
    customCharges: StoredCustomCharge[];
  }

  const readHeraldryCatalog = (): StoredHeraldryCatalog => {
    try {
      if (!fs.existsSync(heraldryCatalogPath)) {
        return { deletedChargeIds: [], customCharges: [] };
      }
      const raw = JSON.parse(fs.readFileSync(heraldryCatalogPath, 'utf8'));
      const deletedChargeIds = Array.isArray(raw?.deletedChargeIds)
        ? Array.from(new Set<string>(raw.deletedChargeIds.filter((x: unknown) => typeof x === 'string' && x.length > 0 && x.length <= 80)))
        : [];
      const customCharges = Array.isArray(raw?.customCharges)
        ? raw.customCharges
            .filter(
              (c: any) =>
                c &&
                typeof c.id === 'string' &&
                typeof c.label === 'string' &&
                typeof c.path === 'string' &&
                c.path.length > 0 &&
                c.path.length <= 200_000
            )
            .map((c: any) => ({
              id: c.id.slice(0, 80),
              label: c.label.slice(0, 80),
              category: VALID_CHARGE_CATEGORIES.has(c.category) ? c.category : 'civic',
              path: c.path,
              viewBoxSize: Number.isFinite(c.viewBoxSize) && c.viewBoxSize > 0 ? Math.min(4096, c.viewBoxSize) : 512,
            }))
        : [];
      return { deletedChargeIds, customCharges };
    } catch {
      return { deletedChargeIds: [], customCharges: [] };
    }
  };

  const writeHeraldryCatalog = (catalog: StoredHeraldryCatalog) => {
    fs.mkdirSync(heraldryCatalogDir, { recursive: true });
    const tmpPath = `${heraldryCatalogPath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(catalog, null, 2), 'utf8');
    fs.renameSync(tmpPath, heraldryCatalogPath);
  };

  const isSafeChargeId = (id: string) => /^[a-z0-9][a-z0-9_-]{0,79}$/i.test(id);
  const isSafeSvgPathData = (d: string) =>
    d.length > 0 &&
    d.length <= 200_000 &&
    /^[MmZzLlHhVvCcSsQqTtAa0-9eE.,+\-\s]+$/.test(d);

  app.get('/api/heraldry/catalog', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, ...readHeraldryCatalog() });
  });

  app.post('/api/heraldry/charges/:id/delete', (req: Request, res: Response) => {
    const id = clampStr(req.params.id, 80);
    if (!isSafeChargeId(id)) {
      res.status(400).json({ ok: false, error: 'Invalid charge identifier.' });
      return;
    }
    try {
      const catalog = readHeraldryCatalog();
      const wasCustom = catalog.customCharges.some((c) => c.id === id);
      if (wasCustom) {
        catalog.customCharges = catalog.customCharges.filter((c) => c.id !== id);
        catalog.deletedChargeIds = catalog.deletedChargeIds.filter((x) => x !== id);
      } else if (!catalog.deletedChargeIds.includes(id)) {
        catalog.deletedChargeIds.push(id);
      }
      writeHeraldryCatalog(catalog);
      res.json({ ok: true, ...catalog });
    } catch (err) {
      console.error('Failed to delete heraldry charge:', err);
      res.status(500).json({ ok: false, error: 'Failed to persist charge deletion.' });
    }
  });

  app.post('/api/heraldry/charges/:id/restore', (req: Request, res: Response) => {
    const id = clampStr(req.params.id, 80);
    if (!isSafeChargeId(id)) {
      res.status(400).json({ ok: false, error: 'Invalid charge identifier.' });
      return;
    }
    try {
      const catalog = readHeraldryCatalog();
      catalog.deletedChargeIds = catalog.deletedChargeIds.filter((x) => x !== id);
      writeHeraldryCatalog(catalog);
      res.json({ ok: true, ...catalog });
    } catch (err) {
      console.error('Failed to restore heraldry charge:', err);
      res.status(500).json({ ok: false, error: 'Failed to restore charge.' });
    }
  });

  app.post('/api/heraldry/custom-charges', (req: Request, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const rawLabel = clampStr(body.label, 64);
    const rawCategory = clampStr(body.category, 24, 'civic');
    const rawPath = typeof body.path === 'string' ? body.path.trim() : '';
    const viewBoxSizeRaw = Number(body.viewBoxSize);
    const viewBoxSize =
      Number.isFinite(viewBoxSizeRaw) && viewBoxSizeRaw > 0 && viewBoxSizeRaw <= 4096
        ? Math.round(viewBoxSizeRaw)
        : 512;

    if (!rawLabel) {
      res.status(400).json({ ok: false, error: 'Please provide a name for the custom SVG charge.' });
      return;
    }
    if (!isSafeSvgPathData(rawPath)) {
      res.status(400).json({
        ok: false,
        error: 'SVG path data contains unsupported commands or characters. Paste valid <path d="..."> coordinates.',
      });
      return;
    }

    const slug = rawLabel
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'emblem';
    const id = `custom-${slug}-${crypto.createHash('sha1').update(`${slug}:${rawPath}`).digest('hex').slice(0, 6)}`;
    const category = VALID_CHARGE_CATEGORIES.has(rawCategory) ? rawCategory : 'civic';

    try {
      const catalog = readHeraldryCatalog();
      catalog.customCharges = catalog.customCharges.filter((c) => c.id !== id);
      catalog.customCharges.unshift({
        id,
        label: rawLabel,
        category,
        path: rawPath,
        viewBoxSize,
      });
      catalog.deletedChargeIds = catalog.deletedChargeIds.filter((x) => x !== id);
      writeHeraldryCatalog(catalog);
      res.json({ ok: true, id, ...catalog });
    } catch (err) {
      console.error('Failed to save custom heraldry SVG:', err);
      res.status(500).json({ ok: false, error: 'Failed to save custom SVG charge.' });
    }
  });

  // Lazily build a single cached gzipped bundle of all relief brush PNGs referenced by reliefAtlas.ts
  // so the browser makes 1 HTTP request instead of 217 separate requests through the preview proxy.
  let cachedBrushBundle: { json: Buffer; gzip: Buffer; etag: string } | null = null;
  const getBrushBundle = () => {
    if (cachedBrushBundle) return cachedBrushBundle;
    const atlasSrcPath = path.resolve(__dirname, 'src', 'engine', 'reliefAtlas.ts');
    const publicDir = path.resolve(__dirname, 'public');
    const brushMap: Record<string, string> = {};
    if (fs.existsSync(atlasSrcPath)) {
      const src = fs.readFileSync(atlasSrcPath, 'utf8');
      const names = Array.from(new Set(Array.from(src.matchAll(/'([^']+\.png)'/g)).map((m) => m[1])));
      for (const name of names) {
        const key = name.startsWith('/') ? name : `/assets/brushes/${name}`;
        const diskPath = path.join(publicDir, key.replace(/^\/+/, ''));
        if (fs.existsSync(diskPath)) {
          const data = fs.readFileSync(diskPath);
          brushMap[key] = `data:image/png;base64,${data.toString('base64')}`;
        }
      }
    }
    const json = Buffer.from(JSON.stringify(brushMap));
    const gzip = zlib.gzipSync(json, { level: 6 });
    const etag = `"${crypto.createHash('sha1').update(json).digest('hex').slice(0, 16)}"`;
    cachedBrushBundle = { json, gzip, etag };
    return cachedBrushBundle;
  };

  app.get('/api/atlas-brushes-bundle', (req: Request, res: Response) => {
    try {
      const bundle = getBrushBundle();
      if (req.headers['if-none-match'] === bundle.etag) {
        res.status(304).end();
        return;
      }
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.setHeader('ETag', bundle.etag);
      res.setHeader('Vary', 'Accept-Encoding');
      const acceptEnc = String(req.headers['accept-encoding'] || '');
      if (acceptEnc.includes('gzip')) {
        res.setHeader('Content-Encoding', 'gzip');
        res.end(bundle.gzip);
      } else {
        res.end(bundle.json);
      }
    } catch (err) {
      console.error('Failed to build brush bundle:', err);
      res.status(500).json({ ok: false, error: 'Failed to build atlas brush bundle' });
    }
  });

  app.post('/api/ai/saga', async (req: Request, res: Response) => {
    const ip = req.ip || 'unknown';
    if (isRateLimited(ip)) {
      res.status(429).json({ ok: false, error: 'Rate limit exceeded. Wait a moment before weaving another saga.' });
      return;
    }

    if (!getConfiguredApiKey()) {
      res.status(503).json({ ok: false, configured: false, error: 'Gemini AI is not configured; using local saga weaver.' });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const protagonistName = clampStr(body.protagonistName, 80, 'Unknown Noble');
    const protagonistTitle = clampStr(body.protagonistTitle, 80, 'Lord');
    const houseName = clampStr(body.houseName, 60, 'House Sovereign');
    const traits = clampList(body.traits, 10, 40);
    const tragicFlaw = clampStr(body.tragicFlaw, 180, 'Unchecked Pride');
    const darkSecret = clampStr(body.darkSecret, 200, 'Hidden Pact');
    const antagonistName = clampStr(body.antagonistName, 80);
    const realmName = clampStr(body.realmName, 80, 'The Realm');
    const burgName = clampStr(body.burgName, 80, 'The Citadel');
    const genre = clampStr(body.genre, 50, 'Dynastic Feud');
    const year = Number(body.year) || 1042;
    const customPremise = clampStr(body.customPremise, 400);

    const prompt = [
      `Write an original medieval high-fantasy chronicle chapter in English.`,
      `World Context: Realm of ${realmName}, Seat of ${burgName}, Year ${year} AC, Genre "${genre}".`,
      `Protagonist: ${protagonistTitle} ${protagonistName} of House ${houseName}.`,
      `Character Traits: ${traits.join(', ') || 'Resolute'}.`,
      `Tragic Flaw: ${tragicFlaw}. Dark Secret: ${darkSecret}.`,
      antagonistName ? `Rival / Antagonist: ${antagonistName}.` : '',
      customPremise ? `Player Custom Premise (weave this centrally into the conflict): ${customPremise}` : '',
      `Produce a literary, atmospheric 2-paragraph narrative prose, one evocative spoken dialogue line, a crisp 1-sentence premise, a title, and immediate political consequences.`,
    ]
      .filter(Boolean)
      .join('\n');

    try {
      const result = await callGeminiWithRetry(async (ai) => {
        const response = await ai.models.generateContent({
          model: MODEL_ID,
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                premise: { type: Type.STRING },
                fullProse: { type: Type.STRING },
                dialogueSnippet: { type: Type.STRING },
                consequences: { type: Type.STRING },
              },
              required: ['title', 'premise', 'fullProse', 'dialogueSnippet', 'consequences'],
            },
          },
        });
        return JSON.parse(response.text || '{}');
      });

      res.json({ ok: true, saga: result });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Saga generation failed';
      res.status(502).json({ ok: false, error: msg });
    }
  });

  app.post('/api/ai/council', async (req: Request, res: Response) => {
    const ip = req.ip || 'unknown';
    if (isRateLimited(ip)) {
      res.status(429).json({ ok: false, error: 'Council chambers are overwhelmed. Wait a moment.' });
      return;
    }

    if (!getConfiguredApiKey()) {
      res.status(503).json({ ok: false, configured: false, error: 'Gemini AI is not configured; using royal steward heuristics.' });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const question = clampStr(body.question, 420);
    if (!question) {
      res.status(400).json({ ok: false, error: 'Please enter a question for the Royal Council.' });
      return;
    }

    const realmName = clampStr(body.realmName, 80, 'The Crown');
    const monarchName = clampStr(body.monarchName, 80, 'Your Grace');
    const year = Number(body.year) || 1042;
    const treasuryGold = Number(body.treasuryGold) || 0;
    const pendingBills = clampList(body.pendingBills, 8, 160);
    const marketShortages = clampList(body.marketShortages, 10, 140);
    const stratumUnrest = clampList(body.stratumUnrest, 8, 140);
    const activeWars = clampList(body.activeWars, 6, 180);

    const advisorName = clampStr(body.advisorName, 80, 'Lord Privy Envoy');
    const advisorRole = clampStr(body.advisorRole, 48, 'Privy Envoy');
    const advisorTraits = clampList(body.advisorTraits, 10, 40);
    const advisorArchetype = clampStr(body.advisorArchetype, 64, 'Pragmatic Statesman');
    const advisorOpinion =
      typeof body.advisorOpinion === 'number' && Number.isFinite(body.advisorOpinion)
        ? Math.round(body.advisorOpinion)
        : null;
    const advisorGrudges = clampList(body.advisorGrudges, 5, 140);
    const advisorPassions = clampList(body.advisorPassions, 3, 40);

    const prompt = [
      `You are ${advisorName}, serving as ${advisorRole} of ${realmName} in Year ${year} AC, addressing ${monarchName}.`,
      `Your Character Traits: ${advisorTraits.join(', ') || 'Pragmatic'}. AI Temperament: ${advisorArchetype}.`,
      advisorPassions.length > 0 ? `Your Natural Skill Passions: ${advisorPassions.join(', ')}.` : '',
      advisorOpinion !== null
        ? `Your Personal Opinion of ${monarchName}: ${advisorOpinion >= 0 ? `+${advisorOpinion}` : advisorOpinion} (scale -100..+100).`
        : '',
      advisorGrudges.length > 0 ? `Active Grudges You Nurse: ${advisorGrudges.join(' | ')}.` : '',
      `Voice Instruction: Speak unmistakably in character matching your office, traits, opinion, and grudges (e.g., Greedy Steward pushes tolls/taxes; Sadistic or bitter Spymaster drops veiled threats; Zealous Chaplain cites scripture; Brave Marshal urges decisive force).`,
      `Crown Treasury: ${Math.round(treasuryGold)}g.`,
      `Pending Council Bills: ${pendingBills.length > 0 ? pendingBills.join(' | ') : 'None'}.`,
      `Burg Market Bottlenecks & Shortages: ${marketShortages.length > 0 ? marketShortages.join(' | ') : 'Markets stable'}.`,
      `Social Stratum Unrest: ${stratumUnrest.length > 0 ? stratumUnrest.join(' | ') : 'Estates calm'}.`,
      `Active Wars & Fronts: ${activeWars.length > 0 ? activeWars.join(' | ') : 'Realm at peace'}.`,
      `Sovereign's Question: "${question}"`,
      `Respond concisely in character with sharp strategic counsel grounded strictly in the provided figures.`,
    ]
      .filter(Boolean)
      .join('\n');

    try {
      const result = await callGeminiWithRetry(async (ai) => {
        const response = await ai.models.generateContent({
          model: MODEL_ID,
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                advisorTitle: { type: Type.STRING },
                verdictHeadline: { type: Type.STRING },
                counsel: { type: Type.STRING },
                actionItems: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
              required: ['advisorTitle', 'verdictHeadline', 'counsel', 'actionItems'],
            },
          },
        });
        return JSON.parse(response.text || '{}');
      });

      res.json({ ok: true, advice: result });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Council inquiry failed';
      res.status(502).json({ ok: false, error: msg });
    }
  });

  app.post('/api/ai/chronicle', async (req: Request, res: Response) => {
    const ip = req.ip || 'unknown';
    if (isRateLimited(ip)) {
      res.status(429).json({ ok: false, error: 'Archivists need a moment between epoch summaries.' });
      return;
    }

    if (!getConfiguredApiKey()) {
      res.status(503).json({ ok: false, configured: false, error: 'Gemini AI is not configured; using local chronicle synthesis.' });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const worldName = clampStr(body.worldName, 80, 'RealmSmith');
    const foundingYear = Number(body.foundingYear) || 1042;
    const currentYear = Number(body.currentYear) || foundingYear;
    const events = clampList(body.events, 20, 200);
    const realms = clampList(body.realms, 10, 80);

    const prompt = [
      `Synthesize an authoritative historical epoch summary for the world of ${worldName}, covering years ${foundingYear} AC to ${currentYear} AC.`,
      `Major Realms: ${realms.join(', ') || 'Independent Crownlands'}.`,
      `Recorded Annals:\n- ${events.join('\n- ') || 'A quiet era of consolidation.'}`,
      `Deliver an evocative 2-paragraph historian's retrospective and highlight the defining turning point of the age.`,
    ].join('\n');

    try {
      const result = await callGeminiWithRetry(async (ai) => {
        const response = await ai.models.generateContent({
          model: MODEL_ID,
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                epochTitle: { type: Type.STRING },
                summary: { type: Type.STRING },
                turningPoint: { type: Type.STRING },
              },
              required: ['epochTitle', 'summary', 'turningPoint'],
            },
          },
        });
        return JSON.parse(response.text || '{}');
      });

      res.json({ ok: true, chronicle: result });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Chronicle synthesis failed';
      res.status(502).json({ ok: false, error: msg });
    }
  });

  // Prefer serving the compiled bundle when available (HMR is disabled in preview),
  // avoiding 150+ unbundled ES module requests per reload that trip the preview proxy rate limit.
  const distDir = path.resolve(__dirname, 'dist');
  const hasBuiltDist = fs.existsSync(path.join(distDir, 'index.html'));
  const shouldServeDist =
    process.env.NODE_ENV === 'production' ||
    (hasBuiltDist && process.env.FORCE_VITE_DEV !== 'true');

  if (shouldServeDist && hasBuiltDist) {
    app.use(express.static(distDir, { maxAge: '1d', etag: true, index: false }));
  }

  // Serve static art assets with browser caching so reloads don't re-hit the preview proxy
  const publicAssetsDir = path.resolve(__dirname, 'public', 'assets');
  if (fs.existsSync(publicAssetsDir)) {
    app.use('/assets', express.static(publicAssetsDir, { maxAge: '1d', etag: true }));
  }
  const publicLogoPath = path.resolve(__dirname, 'public', 'atlas-imperialis-logo.png');
  if (fs.existsSync(publicLogoPath)) {
    app.get('/atlas-imperialis-logo.png', (_req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.sendFile(publicLogoPath);
    });
  }

  if (shouldServeDist && hasBuiltDist) {
    app.get('/{*path}', (_req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    app.get('/@vite/client', (_req: Request, res: Response) => {
      res.type('application/javascript');
      res.send(`
const sheetsMap = new Map();
if (typeof document !== 'undefined') {
  document.querySelectorAll('style[data-vite-dev-id]').forEach((el) => {
    sheetsMap.set(el.getAttribute('data-vite-dev-id'), el);
  });
}
export function updateStyle(id, content) {
  if (typeof document === 'undefined') return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style && style.parentNode) {
    style.parentNode.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  const noop = () => {};
  return {
    data: {},
    accept: noop,
    acceptExports: noop,
    dispose: noop,
    prune: noop,
    invalidate: noop,
    decline: noop,
    on: noop,
    off: noop,
    send: noop,
  };
}
export function injectQuery(url, queryToInject) {
  if (!url || (url[0] !== '.' && url[0] !== '/')) return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}
export class ErrorOverlay extends HTMLElement {}
`);
    });

    let viteMiddleware: RequestHandler | null = null;
    const viteReady = (async () => {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: {
          middlewareMode: true,
          hmr: false,
          ws: false,
        },
        appType: 'spa',
      });
      viteMiddleware = vite.middlewares;
      return vite.middlewares;
    })();

    viteReady.catch((err) => {
      console.error('Vite dev middleware initialization failed:', err);
    });

    app.use(async (req: Request, res: Response, next: NextFunction) => {
      try {
        const mw = viteMiddleware || (await viteReady);
        mw(req, res, next);
      } catch (err) {
        next(err);
      }
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`RealmSmith server listening on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start RealmSmith server:', err);
  process.exit(1);
});
