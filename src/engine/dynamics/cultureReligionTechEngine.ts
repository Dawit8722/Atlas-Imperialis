// src/engine/dynamics/cultureReligionTechEngine.ts
// WD3: Culture-field exposure → hybrid ethnogenesis via namingEngine.
// WD4: Religion schism strain cascade & AI call_synod trigger.
// WD5: Logistic S-curve tech diffusion & 3-channel monopoly leak into leakedSecretsByTech.

import type { WorldState } from '../../types/world';
import { getDepthFlag, recordShadowDisagreement } from '../proceduralDepthCore';
import { appendToLedger } from '../canonicalLedgerEngine';
import { generateRegionName } from '../namingEngine';
import { computeCharacterStats } from '../fantasyTables';

function buildRouteNeighbors(world: WorldState): Map<string, Set<string>> {
  const map = new Map<string, Set<string>>();
  for (const r of world.tradeNetwork?.routes || []) {
    if (!r.fromBurgId || !r.toBurgId) continue;
    if (!map.has(r.fromBurgId)) map.set(r.fromBurgId, new Set());
    if (!map.has(r.toBurgId)) map.set(r.toBurgId, new Set());
    map.get(r.fromBurgId)!.add(r.toBurgId);
    map.get(r.toBurgId)!.add(r.fromBurgId);
  }
  return map;
}

// ---------------------------------------------------------------------------
// WD3 — Culture-Field Exposure & Hybrid Ethnogenesis
// ---------------------------------------------------------------------------
export function stepCultureEthnogenesisMonthly(world: WorldState): {
  mode: 'OFF' | 'SHADOW' | 'LIVE';
  hybridsFormed: number;
  exposurePairsUpdated: number;
} {
  const mode = getDepthFlag(world, 'culture_ethnogenesis');
  if (mode === 'OFF') return { mode, hybridsFormed: 0, exposurePairsUpdated: 0 };

  const curYear = world.currentYear || 1042;
  const curMonth = world.month || 1;
  // Evaluate once per quarter to stay lightweight
  if (curMonth % 3 !== 1) return { mode, hybridsFormed: 0, exposurePairsUpdated: 0 };

  const burgs = world.burgs || [];
  const cultures = world.cultures || [];
  if (burgs.length < 2 || cultures.length < 2) return { mode, hybridsFormed: 0, exposurePairsUpdated: 0 };

  const adj = buildRouteNeighbors(world);
  const exposure = world.cultureExposure ? { ...world.cultureExposure } : {};
  let exposurePairsUpdated = 0;
  let hybridsFormed = 0;
  const lastHybridYear = world.lastCultureHybridYear || 0;

  for (const b of burgs) {
    const homeCulture = b.cultureId || b.culture;
    if (!homeCulture) continue;
    const neighbors = adj.get(b.id);
    if (!neighbors || neighbors.size === 0) continue;

    if (!exposure[b.id]) exposure[b.id] = {};
    for (const nid of neighbors) {
      const nb = burgs.find((x) => x.id === nid);
      const foreign = nb?.cultureId || nb?.culture;
      if (!foreign || foreign === homeCulture) continue;
      const cur = exposure[b.id][foreign] || 0;
      const next = Math.min(100, Math.round((cur + 0.9) * 10) / 10);
      if (mode === 'LIVE') {
        exposure[b.id][foreign] = next;
      }
      exposurePairsUpdated++;

      if (next >= 85 && curYear - lastHybridYear >= 25 && cultures.length < 18 && hybridsFormed === 0) {
        const cA = cultures.find((c) => c.id === homeCulture || c.name === homeCulture);
        const cB = cultures.find((c) => c.id === foreign || c.name === foreign);
        if (!cA || !cB) continue;

        const hybridLabel = `${cA.name.split(/[\s-]/)[0]}-${cB.name.split(/[\s-]/)[0]}`;
        if (mode === 'SHADOW') {
          recordShadowDisagreement(world, {
            module: 'culture_ethnogenesis',
            tick: curYear * 12 + curMonth,
            year: curYear,
            entityId: b.id,
            seam: 'hybrid_ethnogenesis',
            baseline: cultures.length,
            proposed: cultures.length + 1,
            delta: 1,
            note: `Would form hybrid culture ${hybridLabel} at ${b.name}`,
          });
          hybridsFormed++;
          continue;
        }

        const newId = `cul_hyb_${curYear}_${cA.id}_${cB.id}`.slice(0, 48);
        if (!cultures.some((c) => c.id === newId)) {
          cultures.push({
            ...cA,
            id: newId,
            name: hybridLabel,
            originYear: curYear,
            parentCultureIds: [cA.id, cB.id],
            dialectSignature: `${cA.dialectSignature || generateRegionName('Hybrid', 'lowland')} × ${cB.dialectSignature || cB.name}`,
          } as (typeof cultures)[number]);
          b.culture = hybridLabel;
          b.cultureId = newId;
          exposure[b.id][foreign] = 0;
          world.lastCultureHybridYear = curYear;
          hybridsFormed++;
          appendToLedger(world, {
            id: `hist_ethnogen_${curYear}_${newId}`,
            year: curYear,
            month: curMonth,
            category: 'Diplomacy',
            title: `Emergence of the ${hybridLabel} Culture`,
            description: `Generations of trade and intermarriage around ${b.name} blended ${cA.name} and ${cB.name} traditions into the new ${hybridLabel} tongue.`,
            realmId: b.stateId,
            rootCauseTag: 'kinship',
            sourceSystem: 'culture_ethnogenesis',
            severity: 'notable',
            meta: { burgId: b.id, cultureId: newId },
          });
        }
      }
    }
  }

  if (mode === 'LIVE') {
    world.cultureExposure = exposure;
  }
  return { mode, hybridsFormed, exposurePairsUpdated };
}

// ---------------------------------------------------------------------------
// WD4 — Religion Schism Strain Cascade
// ---------------------------------------------------------------------------
export function stepReligionSchismCascadeMonthly(world: WorldState): {
  mode: 'OFF' | 'SHADOW' | 'LIVE';
  schismsTriggered: number;
  synodsNeeded: string[];
} {
  const mode = getDepthFlag(world, 'religion_schism_cascade');
  if (mode === 'OFF') return { mode, schismsTriggered: 0, synodsNeeded: [] };

  const curYear = world.currentYear || 1042;
  const curMonth = world.month || 1;
  if (curMonth % 3 !== 2) return { mode, schismsTriggered: 0, synodsNeeded: [] };

  const religions = world.religions || [];
  if (religions.length === 0) return { mode, schismsTriggered: 0, synodsNeeded: [] };

  const strains: Record<string, number> = { ...(world.schismStrainByReligion || {}) };
  const synodsNeeded: string[] = [];
  let schismsTriggered = 0;

  for (const rel of religions) {
    const followers = (world.burgs || []).filter((b) => b.religionId === rel.id);
    const avgUnrest =
      followers.length > 0
        ? followers.reduce((s, b) => s + (b.unrest || 0), 0) / followers.length
        : 10;
    const famineCount = followers.filter((b) => b.isStarving || b.foodSecurity === 'FAMINE').length;
    const cur = strains[rel.id] || 0;
    const pressure = (avgUnrest > 35 ? 1.4 : -0.3) + famineCount * 0.65;
    const next = Math.max(0, Math.min(100, Math.round((cur + pressure) * 10) / 10));

    if (next >= 60) synodsNeeded.push(rel.id);

    if (mode === 'SHADOW') {
      if (next >= 85 || Math.abs(next - cur) >= 1.2) {
        recordShadowDisagreement(world, {
          module: 'religion_schism_cascade',
          tick: curYear * 12 + curMonth,
          year: curYear,
          entityId: rel.id,
          seam: 'schism_strain',
          baseline: cur,
          proposed: next,
          delta: Math.round((next - cur) * 10) / 10,
        });
      }
      continue;
    }

    strains[rel.id] = next;
    const lastSchism = world.lastReformationSchismYear || 0;
    if (next >= 92 && curYear - lastSchism >= 30 && schismsTriggered === 0) {
      strains[rel.id] = 35;
      world.lastReformationSchismYear = curYear;
      schismsTriggered++;
      appendToLedger(world, {
        id: `hist_schism_strain_${curYear}_${rel.id}`,
        year: curYear,
        month: curMonth,
        category: 'Religious Schism',
        title: `Doctrinal Schism Shakes ${rel.name}`,
        description: `Prolonged unrest and scarcity fractured ${rel.name}; rival prelates demand an ecumenical synod.`,
        rootCauseTag: 'faith',
        sourceSystem: 'religion_schism_cascade',
        severity: 'landmark',
        meta: { religionId: rel.id, strain: next },
      });
    }
  }

  if (mode === 'LIVE') {
    world.schismStrainByReligion = strains;
  }
  return { mode, schismsTriggered, synodsNeeded };
}

// ---------------------------------------------------------------------------
// WD5 — Tech Diffusion S-Curves & 3-Channel Monopoly Leaks
// ---------------------------------------------------------------------------
export function stepTechDiffusionAndLeaksMonthly(world: WorldState): {
  mode: 'OFF' | 'SHADOW' | 'LIVE';
  curvesUpdated: number;
  leaksRecorded: number;
} {
  const mode = getDepthFlag(world, 'tech_diffusion_curve');
  if (mode === 'OFF') return { mode, curvesUpdated: 0, leaksRecorded: 0 };

  const curYear = world.currentYear || 1042;
  const curMonth = world.month || 1;
  if (curMonth % 3 !== 0) return { mode, curvesUpdated: 0, leaksRecorded: 0 };

  const techState = world.techState;
  if (!techState || !techState.firstMoverByTech) {
    return { mode, curvesUpdated: 0, leaksRecorded: 0 };
  }

  const firstMovers = Object.entries(techState.firstMoverByTech);
  if (firstMovers.length === 0) return { mode, curvesUpdated: 0, leaksRecorded: 0 };

  const adj = buildRouteNeighbors(world);
  const curves: Record<string, Record<string, number>> = { ...(world.techDiffusionCurves || {}) };
  const burgs = world.burgs || [];
  let curvesUpdated = 0;
  let leaksRecorded = 0;

  for (const [techId, fm] of firstMovers) {
    if (!curves[fm.burgId]) curves[fm.burgId] = {};
    if ((curves[fm.burgId][techId] || 0) < 1) curves[fm.burgId][techId] = 1;

    for (const b of burgs) {
      if (b.id === fm.burgId) continue;
      if (!curves[b.id]) curves[b.id] = {};
      const cur = curves[b.id][techId] ?? 0.02;
      if (cur >= 0.999) continue;

      const connectedToSource = adj.get(b.id)?.has(fm.burgId) ?? false;
      const k = connectedToSource ? 0.24 : 0.08;
      // Logistic S-curve step: dp = k * p * (1 - p)
      const next = Math.min(1, Math.round((cur + k * cur * (1 - cur)) * 10000) / 10000);

      if (mode === 'SHADOW') {
        if (next >= 0.5 && cur < 0.5) {
          recordShadowDisagreement(world, {
            module: 'tech_diffusion_curve',
            tick: curYear * 12 + curMonth,
            year: curYear,
            entityId: `${b.id}:${techId}`,
            seam: 'diffusion_midpoint',
            baseline: cur,
            proposed: next,
            delta: next - cur,
          });
        }
        continue;
      }

      curves[b.id][techId] = next;
      curvesUpdated++;

      // 3-channel monopoly leak when foreign burg crosses 0.45 adoption
      if (b.stateId && b.stateId !== fm.realmId && next >= 0.45 && cur < 0.45) {
        if (!techState.leakedSecretsByTech) techState.leakedSecretsByTech = {};
        if (!techState.leakedSecretsByTech[techId]) techState.leakedSecretsByTech[techId] = [];
        const list = techState.leakedSecretsByTech[techId];
        const channel = connectedToSource
          ? 'trade_caravan'
          : (world.characters || []).some(
              (c) => c.isAlive !== false && c.realmId === b.stateId && c.role === 'Spymaster' && computeCharacterStats(c).intrigue >= 10
            )
          ? 'spy_network'
          : 'scholar_defection';
        const token = `${b.stateId}:${channel}`;
        if (!list.includes(b.stateId) && !list.includes(token)) {
          list.push(token);
          leaksRecorded++;
          appendToLedger(world, {
            id: `hist_tech_leak_${curYear}_${techId}_${b.stateId}`,
            year: curYear,
            month: curMonth,
            category: 'Diplomacy',
            title: `Secret of ${techId.replace(/_/g, ' ')} Leaked via ${channel.replace(/_/g, ' ')}`,
            description: `Artisans and agents in ${b.name} acquired techniques of ${techId.replace(/_/g, ' ')} from ${fm.realmId} through ${channel.replace(/_/g, ' ')}.`,
            realmId: b.stateId,
            rootCauseTag: 'information',
            sourceSystem: 'tech_diffusion_curve',
            severity: 'minor',
            meta: { techId, channel, burgId: b.id },
          });
        }
      }
    }
  }

  if (mode === 'LIVE') {
    world.techDiffusionCurves = curves;
  }
  return { mode, curvesUpdated, leaksRecorded };
}
