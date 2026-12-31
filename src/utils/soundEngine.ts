import { useEffect, useState } from 'react';
import type { Season } from '../types/world';
import { SOUNDTRACK_TRACKS, type MusicMood, type SoundtrackTrack } from '../data/soundtrackManifest';
export type { MusicMood, SoundtrackTrack };

export type AmbienceScene = 'none' | 'realm' | 'hearth' | 'cabin' | 'orrery' | 'map';
export type SfxId =
  | 'click'
  | 'parchment'
  | 'seal'
  | 'coin'
  | 'gavel'
  | 'latch'
  | 'whoosh'
  | 'dice'
  | 'bell'
  | 'horn'
  | 'solemn'
  | 'accord'
  | 'coronation'
  | 'siege_bell'
  | 'blight'
  | 'chime_sacred';

export interface PlaySfxOptions {
  /** Subtle normalized pan offset (-1 left .. +1 right); softly clamped to [-0.38, 0.38]. */
  pan?: number;
  /** Pitch shift in semitones (clamped to [-3, +3]) for subtle cultural/regional tinting. */
  semitones?: number;
  /** Bypass fast-forward suppression (used for manual test buttons in Settings). */
  force?: boolean;
  /** Optional toggle direction for mechanical cues like `latch`. */
  direction?: 'up' | 'down';
}

export interface SoundSettings {
  enabled: boolean;
  ambience: boolean;
  music: boolean;
  volume: number; // Master volume 0..1
  ambienceVolume: number; // 0..1
  musicVolume: number; // 0..1
  sfxVolume: number; // 0..1
  eventsVolume: number; // 0..1
  muteStingsInFastForward: boolean;
}

const STORAGE_KEY_V2 = 'atlas_imperialis_sound_v2';
const STORAGE_KEY_V1 = 'atlas_imperialis_sound_v1';

const DEFAULT_SETTINGS: SoundSettings = {
  enabled: false, // Strictly opt-in: zero AudioContext created until user clicks enable
  ambience: true,
  music: true,
  volume: 0.45,
  ambienceVolume: 0.7,
  musicVolume: 0.45,
  sfxVolume: 0.85,
  eventsVolume: 0.75,
  muteStingsInFastForward: true,
};

const EVENT_STING_IDS = new Set<SfxId>([
  'bell',
  'horn',
  'solemn',
  'accord',
  'coronation',
  'siege_bell',
  'blight',
  'chime_sacred',
]);

const SFX_COOLDOWN_MS: Record<SfxId, number> = {
  click: 65,
  latch: 90,
  parchment: 140,
  coin: 160,
  dice: 180,
  seal: 220,
  gavel: 240,
  whoosh: 260,
  bell: 320,
  siege_bell: 350,
  horn: 450,
  accord: 450,
  coronation: 500,
  solemn: 500,
  blight: 600,
  chime_sacred: 500,
};

const MAX_CONCURRENT_SFX = 4;
const MAX_CONCURRENT_EVENTS = 1;

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return v < min ? min : v > max ? max : v;
}

function jitter(amount: number): number {
  return 1 + (Math.random() * 2 - 1) * amount;
}

function semitoneRatio(semitones?: number): number {
  if (!semitones) return 1;
  return Math.pow(2, clamp(semitones, -3, 3) / 12);
}

function loadSettings(): SoundSettings {
  if (typeof window === 'undefined') return { ...DEFAULT_SETTINGS };
  try {
    const rawV2 = window.localStorage.getItem(STORAGE_KEY_V2);
    if (rawV2) {
      const parsed = JSON.parse(rawV2) as Partial<SoundSettings>;
      return {
        enabled: Boolean(parsed.enabled),
        ambience: parsed.ambience !== false,
        music: parsed.music !== false,
        volume: typeof parsed.volume === 'number' ? clamp01(parsed.volume) : DEFAULT_SETTINGS.volume,
        ambienceVolume:
          typeof parsed.ambienceVolume === 'number'
            ? clamp01(parsed.ambienceVolume)
            : DEFAULT_SETTINGS.ambienceVolume,
        musicVolume:
          typeof parsed.musicVolume === 'number'
            ? clamp01(parsed.musicVolume)
            : DEFAULT_SETTINGS.musicVolume,
        sfxVolume:
          typeof parsed.sfxVolume === 'number' ? clamp01(parsed.sfxVolume) : DEFAULT_SETTINGS.sfxVolume,
        eventsVolume:
          typeof parsed.eventsVolume === 'number'
            ? clamp01(parsed.eventsVolume)
            : DEFAULT_SETTINGS.eventsVolume,
        muteStingsInFastForward: parsed.muteStingsInFastForward !== false,
      };
    }
    // Seamless migration from v1 settings
    const rawV1 = window.localStorage.getItem(STORAGE_KEY_V1);
    if (rawV1) {
      const parsed = JSON.parse(rawV1) as Partial<SoundSettings>;
      return {
        ...DEFAULT_SETTINGS,
        enabled: Boolean(parsed.enabled),
        ambience: parsed.ambience !== false,
        volume: typeof parsed.volume === 'number' ? clamp01(parsed.volume) : DEFAULT_SETTINGS.volume,
      };
    }
    return { ...DEFAULT_SETTINGS };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function saveSettings(next: SoundSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY_V2, JSON.stringify(next));
  } catch {
    // Ignore storage quota / privacy errors
  }
}

const SEASON_WIND_FREQ: Record<Season, number> = {
  Spring: 260,
  Summer: 210,
  Autumn: 310,
  Winter: 430,
};

// Module-level singleton state — lazy-initialized only once the user enables audio.
let settings: SoundSettings = loadSettings();
const listeners = new Set<(s: SoundSettings) => void>();

let ctx: AudioContext | null = null;
let masterGain: GainNode | null = null;
let limiterNode: DynamicsCompressorNode | null = null;
let ambienceBus: GainNode | null = null;
let musicBus: GainNode | null = null;
let sfxBus: GainNode | null = null;
let eventBus: GainNode | null = null;
let ambienceFilter: BiquadFilterNode | null = null;
let ambienceGain: GainNode | null = null;
let ambienceSource: AudioBufferSourceNode | null = null;
let ambienceLfo: OscillatorNode | null = null;
let ambienceLfoGain: GainNode | null = null;
let noiseBuffer: AudioBuffer | null = null;

// Dual-deck streaming soundtrack state
interface MusicDeck {
  el: HTMLAudioElement;
  source: MediaElementAudioSourceNode;
  gain: GainNode;
  track: SoundtrackTrack | null;
}

const MUSIC_CROSSFADE_SEC = 3.5;
const MUSIC_MIN_HOLD_MS = 35_000;
const MUSIC_BREATH_MIN_MS = 18_000;
const MUSIC_BREATH_MAX_MS = 32_000;

let musicDecks: [MusicDeck, MusicDeck] | null = null;
let activeDeckIdx: 0 | 1 = 0;
let currentMusicMood: MusicMood = 'title';
let lastMusicSwitchAt = 0;
let musicGapTimer: number | null = null;
let failedTrackIds = new Set<string>();
const playedTrackHistory = new Map<string, string[]>();
let nowPlayingTrack: SoundtrackTrack | null = null;
const nowPlayingListeners = new Set<(track: SoundtrackTrack | null) => void>();
let uploadedTracks: SoundtrackTrack[] = [];
const soundtrackCountListeners = new Set<(count: number) => void>();
let uploadedSoundtracksHydrated = false;

function getAllTracks(): SoundtrackTrack[] {
  if (uploadedTracks.length === 0) return [...SOUNDTRACK_TRACKS];
  return [...SOUNDTRACK_TRACKS, ...uploadedTracks];
}

function notifySoundtrackCount(): void {
  const count = getAllTracks().length;
  soundtrackCountListeners.forEach((fn) => fn(count));
}

let currentScene: AmbienceScene = 'none';
let currentSeason: Season = 'Spring';
let currentMapZone: 'overview' | 'ocean' | 'city' | 'mountain' | 'siege' | 'land' = 'overview';
let currentMapZoomNorm = 0; // 0 = continental overview, 1 = zoomed in closely
let isFastForwardMode = false;
let isOverlayMuffled = false;
let duckRestoreTimer: number | null = null;
let detailTimer: number | null = null;
let visibilityBound = false;
let activeSfxVoices = 0;
let activeEventVoices = 0;
let lastSfxAt: Partial<Record<SfxId, number>> = {};

function notify(): void {
  const snapshot = { ...settings };
  listeners.forEach((fn) => fn(snapshot));
}

function notifyNowPlaying(): void {
  nowPlayingListeners.forEach((fn) => fn(nowPlayingTrack));
}

function effectiveAmbienceBusGain(): number {
  if (!settings.enabled || !settings.ambience) return 0;
  return settings.ambienceVolume * (isOverlayMuffled ? 0.52 : 1);
}

function effectiveMusicBusGain(): number {
  if (!settings.enabled || !settings.music) return 0;
  return settings.musicVolume * (isOverlayMuffled ? 0.58 : 1);
}

function syncBusGains(timeConstant = 0.08): void {
  if (!ctx || !masterGain || !ambienceBus || !musicBus || !sfxBus || !eventBus) return;
  const now = ctx.currentTime;
  masterGain.gain.setTargetAtTime(settings.enabled ? settings.volume : 0, now, timeConstant);
  ambienceBus.gain.setTargetAtTime(effectiveAmbienceBusGain(), now, Math.max(0.18, timeConstant));
  musicBus.gain.setTargetAtTime(effectiveMusicBusGain(), now, Math.max(0.22, timeConstant));
  sfxBus.gain.setTargetAtTime(settings.enabled ? settings.sfxVolume : 0, now, timeConstant);
  eventBus.gain.setTargetAtTime(settings.enabled ? settings.eventsVolume : 0, now, timeConstant);
}

function ensureContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const AudioCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return null;
    try {
      ctx = new AudioCtor();

      masterGain = ctx.createGain();
      masterGain.gain.value = settings.enabled ? settings.volume : 0;

      // Soft limiter so layered war horn + bell + parchment never clip
      limiterNode = ctx.createDynamicsCompressor();
      limiterNode.threshold.value = -14;
      limiterNode.knee.value = 12;
      limiterNode.ratio.value = 4;
      limiterNode.attack.value = 0.01;
      limiterNode.release.value = 0.18;

      ambienceBus = ctx.createGain();
      ambienceBus.gain.value = effectiveAmbienceBusGain();

      musicBus = ctx.createGain();
      musicBus.gain.value = effectiveMusicBusGain();

      sfxBus = ctx.createGain();
      sfxBus.gain.value = settings.enabled ? settings.sfxVolume : 0;

      eventBus = ctx.createGain();
      eventBus.gain.value = settings.enabled ? settings.eventsVolume : 0;

      ambienceBus.connect(limiterNode);
      musicBus.connect(limiterNode);
      sfxBus.connect(limiterNode);
      eventBus.connect(limiterNode);
      limiterNode.connect(masterGain);
      masterGain.connect(ctx.destination);

      // Single reusable 2s warm-filtered noise buffer shared across wind, crackle, parchment, and snaps
      const sampleRate = ctx.sampleRate;
      const length = sampleRate * 2;
      noiseBuffer = ctx.createBuffer(1, length, sampleRate);
      const data = noiseBuffer.getChannelData(0);
      let b0 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.96 * b0 + white * 0.08;
        data[i] = Math.max(-1, Math.min(1, b0 * 2.4 + white * 0.14));
      }
    } catch {
      ctx = null;
      return null;
    }
  }

  if (!visibilityBound) {
    visibilityBound = true;
    document.addEventListener('visibilitychange', handleVisibilityChange);
  }

  if (ctx.state === 'suspended' && settings.enabled && !document.hidden) {
    void ctx.resume().catch(() => {});
  }
  return ctx;
}

function clearMusicGapTimer(): void {
  if (musicGapTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(musicGapTimer);
    musicGapTimer = null;
  }
}

function ensureMusicDecks(audio: AudioContext): [MusicDeck, MusicDeck] | null {
  if (!musicBus) return null;
  if (musicDecks) return musicDecks;
  const makeDeck = (idx: 0 | 1): MusicDeck => {
    const el = new Audio();
    el.preload = 'none';
    el.crossOrigin = 'anonymous';
    const source = audio.createMediaElementSource(el);
    const gain = audio.createGain();
    gain.gain.value = 0;
    source.connect(gain);
    gain.connect(musicBus!);
    const deck: MusicDeck = { el, source, gain, track: null };
    el.addEventListener('ended', () => {
      if (activeDeckIdx !== idx || !settings.enabled || !settings.music || document.hidden) return;
      nowPlayingTrack = null;
      notifyNowPlaying();
      clearMusicGapTimer();
      const delay = MUSIC_BREATH_MIN_MS + Math.random() * (MUSIC_BREATH_MAX_MS - MUSIC_BREATH_MIN_MS);
      musicGapTimer = window.setTimeout(() => {
        musicGapTimer = null;
        if (settings.enabled && settings.music && !document.hidden) {
          startNextMusicTrack(currentMusicMood, true);
        }
      }, delay);
    });
    el.addEventListener('error', () => {
      if (deck.track) {
        failedTrackIds.add(deck.track.id);
      }
      if (activeDeckIdx === idx && settings.enabled && settings.music && !document.hidden) {
        const remaining = getAllTracks().filter((t) => !failedTrackIds.has(t.id));
        if (remaining.length > 0) {
          startNextMusicTrack(currentMusicMood, true);
        } else {
          nowPlayingTrack = null;
          notifyNowPlaying();
        }
      }
    });
    return deck;
  };
  try {
    musicDecks = [makeDeck(0), makeDeck(1)];
    return musicDecks;
  } catch {
    return null;
  }
}

function pickTrackForMood(mood: MusicMood): SoundtrackTrack | null {
  const usable = getAllTracks().filter((t) => !failedTrackIds.has(t.id));
  if (usable.length === 0) return null;
  const moodPool = usable.filter((t) => t.mood === mood);
  const pool = moodPool.length > 0 ? moodPool : usable;
  const bucketKey = moodPool.length > 0 ? mood : '__all__';
  const recent = playedTrackHistory.get(bucketKey) ?? [];
  let candidates = pool.filter((t) => !recent.includes(t.id));
  if (candidates.length === 0) {
    // Reset history for this bucket while avoiding immediate back-to-back repeat when possible
    const lastId = nowPlayingTrack?.id;
    candidates = pool.length > 1 && lastId ? pool.filter((t) => t.id !== lastId) : pool;
    playedTrackHistory.set(bucketKey, []);
  }
  const chosen = candidates[Math.floor(Math.random() * candidates.length)] ?? pool[0];
  const updated = [...(playedTrackHistory.get(bucketKey) ?? []), chosen.id].slice(-Math.max(1, pool.length - 1));
  playedTrackHistory.set(bucketKey, updated);
  return chosen;
}

function startNextMusicTrack(
  mood: MusicMood,
  force = false,
  explicitTrack?: SoundtrackTrack
): void {
  if (!settings.enabled || !settings.music || document.hidden) return;
  const allTracks = getAllTracks();
  if (allTracks.length === 0) return;
  const audio = ensureContext();
  if (!audio) return;
  const decks = ensureMusicDecks(audio);
  if (!decks) return;

  const nowMs = Date.now();
  const activeDeck = decks[activeDeckIdx];
  if (!force && activeDeck.track && !activeDeck.el.paused && activeDeck.track.mood === mood) {
    return;
  }
  if (!force && activeDeck.track && !activeDeck.el.paused && nowMs - lastMusicSwitchAt < MUSIC_MIN_HOLD_MS) {
    return;
  }

  const nextTrack = explicitTrack ?? pickTrackForMood(mood);
  if (!nextTrack) return;

  clearMusicGapTimer();
  const nextIdx: 0 | 1 = activeDeckIdx === 0 ? 1 : 0;
  const outDeck = decks[activeDeckIdx];
  const inDeck = decks[nextIdx];

  inDeck.track = nextTrack;
  inDeck.el.src = nextTrack.src;
  inDeck.el.currentTime = 0;

  const now = audio.currentTime;
  const targetGain = clamp(nextTrack.gain ?? 1.0, 0, 1.5);
  inDeck.gain.gain.cancelScheduledValues(now);
  inDeck.gain.gain.setValueAtTime(0, now);
  inDeck.gain.gain.linearRampToValueAtTime(targetGain, now + MUSIC_CROSSFADE_SEC);

  outDeck.gain.gain.cancelScheduledValues(now);
  outDeck.gain.gain.setValueAtTime(outDeck.gain.gain.value, now);
  outDeck.gain.gain.linearRampToValueAtTime(0, now + MUSIC_CROSSFADE_SEC);
  const fadingDeck = outDeck;
  window.setTimeout(() => {
    if (activeDeckIdx !== (nextIdx === 0 ? 1 : 0)) {
      fadingDeck.el.pause();
    }
  }, Math.round(MUSIC_CROSSFADE_SEC * 1000) + 120);

  activeDeckIdx = nextIdx;
  lastMusicSwitchAt = nowMs;
  nowPlayingTrack = nextTrack;
  notifyNowPlaying();
  void inDeck.el.play().catch(() => {
    // Autoplay blocked or file missing; handled gracefully on next interaction or error event
  });
}

function pauseMusicDecks(): void {
  clearMusicGapTimer();
  if (!musicDecks) return;
  musicDecks[0].el.pause();
  musicDecks[1].el.pause();
}

function syncMusicPlayback(): void {
  if (!settings.enabled || !settings.music || document.hidden || getAllTracks().length === 0) {
    pauseMusicDecks();
    return;
  }
  const audio = ensureContext();
  if (!audio) return;
  const decks = ensureMusicDecks(audio);
  if (!decks) return;
  const activeDeck = decks[activeDeckIdx];
  if (activeDeck.track && activeDeck.el.paused && !activeDeck.el.ended) {
    void activeDeck.el.play().catch(() => {});
  } else if (!activeDeck.track || activeDeck.el.ended) {
    startNextMusicTrack(currentMusicMood, true);
  }
}

function handleVisibilityChange(): void {
  if (!ctx) return;
  if (document.hidden || !settings.enabled) {
    clearDetailTimer();
    clearDuckTimer();
    pauseMusicDecks();
    if (ctx.state === 'running') {
      void ctx.suspend().catch(() => {});
    }
  } else {
    void ctx.resume().catch(() => {});
    syncBusGains(0.12);
    syncAmbience();
    syncMusicPlayback();
  }
}

function clearDetailTimer(): void {
  if (detailTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(detailTimer);
    detailTimer = null;
  }
}

function clearDuckTimer(): void {
  if (duckRestoreTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(duckRestoreTimer);
    duckRestoreTimer = null;
  }
}

function duckAmbience(holdMs = 1350): void {
  if (!ctx || !settings.enabled) return;
  clearDuckTimer();
  if (ambienceBus && settings.ambience) {
    ambienceBus.gain.setTargetAtTime(effectiveAmbienceBusGain() * 0.62, ctx.currentTime, 0.06);
  }
  if (musicBus && settings.music) {
    musicBus.gain.setTargetAtTime(effectiveMusicBusGain() * 0.55, ctx.currentTime, 0.08);
  }
  duckRestoreTimer = window.setTimeout(() => {
    duckRestoreTimer = null;
    if (!ctx || !settings.enabled) return;
    if (ambienceBus) {
      ambienceBus.gain.setTargetAtTime(effectiveAmbienceBusGain(), ctx.currentTime, 0.55);
    }
    if (musicBus) {
      musicBus.gain.setTargetAtTime(effectiveMusicBusGain(), ctx.currentTime, 0.75);
    }
  }, holdMs);
}

function scheduleAmbientDetail(): void {
  clearDetailTimer();
  if (!settings.enabled || !settings.ambience || !ctx || document.hidden) return;
  if (currentScene === 'map') {
    if (
      isOverlayMuffled ||
      currentMapZoomNorm < 0.35 ||
      (currentMapZone !== 'siege' && currentMapZone !== 'city' && currentMapZone !== 'ocean')
    ) {
      return;
    }
    const zone = currentMapZone;
    const delayMs =
      zone === 'siege'
        ? 3600 + Math.random() * 2400
        : zone === 'city'
        ? 7500 + Math.random() * 6500
        : 5200 + Math.random() * 4800;
    detailTimer = window.setTimeout(() => {
      detailTimer = null;
      if (!ctx || !ambienceBus || !settings.enabled || !settings.ambience || document.hidden) return;
      if (zone === 'siege') {
        playDistantDrum(ctx, ambienceBus);
      } else if (zone === 'city') {
        playDistantBellGlint(ctx, ambienceBus);
      } else {
        playSurfBreath(ctx, ambienceBus);
      }
      scheduleAmbientDetail();
    }, delayMs);
    return;
  }

  if (
    currentScene !== 'hearth' &&
    currentScene !== 'realm' &&
    currentScene !== 'cabin' &&
    currentScene !== 'orrery'
  ) {
    return;
  }

  const isHearth = currentScene === 'hearth';
  const isCabin = currentScene === 'cabin';
  const isOrrery = currentScene === 'orrery';
  const delayMs = isHearth
    ? 240 + Math.random() * 760
    : isCabin
    ? 4800 + Math.random() * 6200
    : isOrrery
    ? 1700 + Math.random() * 2400
    : 900 + Math.random() * 2200;

  detailTimer = window.setTimeout(() => {
    detailTimer = null;
    if (!ctx || !ambienceBus || !settings.enabled || !settings.ambience || document.hidden) return;
    if (isCabin) {
      playTimberCreak(ctx, ambienceBus);
    } else if (isOrrery) {
      playClockworkTick(ctx, ambienceBus);
    } else {
      playEmberPop(ctx, ambienceBus, isHearth ? 0.058 : 0.03);
    }
    scheduleAmbientDetail();
  }, delayMs);
}

function playDistantDrum(audio: AudioContext, dest: AudioNode): void {
  const now = audio.currentTime;
  [0, 0.24].forEach((offset, i) => {
    const osc = audio.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime((i === 0 ? 74 : 66) * jitter(0.05), now + offset);
    osc.frequency.exponentialRampToValueAtTime(38, now + offset + 0.22);
    const gain = audio.createGain();
    gain.gain.setValueAtTime(0.0001, now + offset);
    gain.gain.linearRampToValueAtTime(i === 0 ? 0.055 : 0.04, now + offset + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.34);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(now + offset);
    osc.stop(now + offset + 0.38);
  });
}

function playDistantBellGlint(audio: AudioContext, dest: AudioNode): void {
  const now = audio.currentTime;
  const osc = audio.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(587.3 * jitter(0.03), now);
  const gain = audio.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(0.014, now + 0.03);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.25);
  osc.connect(gain);
  gain.connect(dest);
  osc.start(now);
  osc.stop(now + 1.3);
}

function playSurfBreath(audio: AudioContext, dest: AudioNode): void {
  if (!noiseBuffer) return;
  const now = audio.currentTime;
  const src = audio.createBufferSource();
  src.buffer = noiseBuffer;
  const filter = audio.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(140, now);
  filter.frequency.exponentialRampToValueAtTime(320, now + 1.1);
  filter.frequency.exponentialRampToValueAtTime(110, now + 2.6);
  const gain = audio.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(0.045, now + 1.0);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.7);
  src.connect(filter);
  filter.connect(gain);
  gain.connect(dest);
  src.start(now, Math.random() * 0.6, 2.8);
}

function playEmberPop(audio: AudioContext, dest: AudioNode, peak: number): void {
  if (!noiseBuffer) return;
  const now = audio.currentTime;
  const src = audio.createBufferSource();
  src.buffer = noiseBuffer;
  const filter = audio.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 1400 + Math.random() * 2600;
  filter.Q.value = 3.2;
  const gain = audio.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(peak * (0.4 + Math.random() * 0.6), now + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.028 + Math.random() * 0.035);
  src.connect(filter);
  filter.connect(gain);
  gain.connect(dest);
  src.start(now, Math.random() * 1.4, 0.07);
}

function playTimberCreak(audio: AudioContext, dest: AudioNode): void {
  const now = audio.currentTime;
  const osc = audio.createOscillator();
  osc.type = 'triangle';
  const startFreq = 72 + Math.random() * 26;
  osc.frequency.setValueAtTime(startFreq, now);
  osc.frequency.exponentialRampToValueAtTime(startFreq * 0.72, now + 0.55);
  const filter = audio.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 140;
  filter.Q.value = 4.0;
  const gain = audio.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(0.024, now + 0.14);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.62);
  osc.connect(filter);
  filter.connect(gain);
  gain.connect(dest);
  osc.start(now);
  osc.stop(now + 0.65);
}

function playClockworkTick(audio: AudioContext, dest: AudioNode): void {
  const now = audio.currentTime;
  const osc = audio.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(2650 + Math.random() * 650, now);
  const gain = audio.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(0.011 * jitter(0.2), now + 0.002);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.022);
  osc.connect(gain);
  gain.connect(dest);
  osc.start(now);
  osc.stop(now + 0.028);
}

function stopAmbienceNodes(): void {
  clearDetailTimer();
  clearDuckTimer();
  try {
    ambienceSource?.stop();
  } catch {
    // Already stopped
  }
  try {
    ambienceLfo?.stop();
  } catch {
    // Already stopped
  }
  ambienceSource?.disconnect();
  ambienceLfo?.disconnect();
  ambienceLfoGain?.disconnect();
  ambienceFilter?.disconnect();
  ambienceGain?.disconnect();
  ambienceSource = null;
  ambienceLfo = null;
  ambienceLfoGain = null;
  ambienceFilter = null;
  ambienceGain = null;
}

function getAmbienceProfile(scene: AmbienceScene): {
  type: BiquadFilterType;
  freq: number;
  q: number;
  gain: number;
  lfoHz: number;
  lfoDepth: number;
} {
  switch (scene) {
    case 'hearth':
      return { type: 'lowpass', freq: 195, q: 0.7, gain: 0.2, lfoHz: 0.22, lfoDepth: 38 };
    case 'realm':
      return { type: 'lowpass', freq: 155, q: 0.6, gain: 0.14, lfoHz: 0.12, lfoDepth: 22 };
    case 'cabin':
      return { type: 'bandpass', freq: 240, q: 0.9, gain: 0.21, lfoHz: 0.11, lfoDepth: 95 };
    case 'orrery':
      return { type: 'bandpass', freq: 340, q: 1.1, gain: 0.11, lfoHz: 0.09, lfoDepth: 65 };
    case 'map': {
      const seasonBase = SEASON_WIND_FREQ[currentSeason] ?? 260;
      const zoneFreqBias =
        currentMapZone === 'mountain'
          ? 1.24
          : currentMapZone === 'ocean'
          ? 0.92
          : currentMapZone === 'city'
          ? 0.78
          : currentMapZone === 'siege'
          ? 0.72
          : 1.0;
      const zoomFreqScale = 1.06 - currentMapZoomNorm * 0.24;
      const rawFreq = seasonBase * zoneFreqBias * zoomFreqScale;
      const baseGain =
        currentMapZone === 'ocean'
          ? 0.115
          : currentMapZone === 'mountain'
          ? 0.105
          : currentMapZone === 'siege'
          ? 0.095
          : 0.085;
      return {
        type: currentMapZone === 'ocean' ? 'bandpass' : 'lowpass',
        freq: isOverlayMuffled ? Math.max(135, rawFreq * 0.62) : Math.max(145, rawFreq),
        q: currentMapZone === 'ocean' ? 0.85 : 0.8,
        gain: baseGain * (0.9 + currentMapZoomNorm * 0.18),
        lfoHz: currentMapZone === 'ocean' ? 0.12 : currentMapZone === 'mountain' ? 0.15 : 0.1,
        lfoDepth: currentMapZone === 'ocean' ? 75 : currentMapZone === 'mountain' ? 68 : 48,
      };
    }
    default:
      return { type: 'lowpass', freq: 160, q: 0.7, gain: 0, lfoHz: 0.1, lfoDepth: 0 };
  }
}

function syncAmbience(): void {
  if (!settings.enabled || !settings.ambience || currentScene === 'none' || document.hidden) {
    clearDetailTimer();
    if (ambienceGain && ctx) {
      ambienceGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.18);
    }
    if (!settings.enabled || !settings.ambience || currentScene === 'none') {
      stopAmbienceNodes();
    }
    return;
  }

  const audio = ensureContext();
  if (!audio || !ambienceBus || !noiseBuffer) return;

  const profile = getAmbienceProfile(currentScene);
  const now = audio.currentTime;

  if (!ambienceSource || !ambienceGain || !ambienceFilter || !ambienceLfo || !ambienceLfoGain) {
    const src = audio.createBufferSource();
    src.buffer = noiseBuffer;
    src.loop = true;

    const filter = audio.createBiquadFilter();
    filter.type = profile.type;
    filter.frequency.setValueAtTime(profile.freq, now);
    filter.Q.setValueAtTime(profile.q, now);

    const gain = audio.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.setTargetAtTime(profile.gain, now, 0.45);

    const lfo = audio.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(profile.lfoHz, now);
    const lfoGain = audio.createGain();
    lfoGain.gain.setValueAtTime(profile.lfoDepth, now);

    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ambienceBus);

    src.start(now);
    lfo.start(now);

    ambienceSource = src;
    ambienceFilter = filter;
    ambienceGain = gain;
    ambienceLfo = lfo;
    ambienceLfoGain = lfoGain;
  } else {
    ambienceFilter.type = profile.type;
    ambienceFilter.frequency.setTargetAtTime(profile.freq, now, 0.35);
    ambienceFilter.Q.setTargetAtTime(profile.q, now, 0.35);
    ambienceGain.gain.setTargetAtTime(profile.gain, now, 0.4);
    ambienceLfo.frequency.setTargetAtTime(profile.lfoHz, now, 0.35);
    ambienceLfoGain.gain.setTargetAtTime(profile.lfoDepth, now, 0.35);
  }

  scheduleAmbientDetail();
}

export function getSoundSettings(): SoundSettings {
  return { ...settings };
}

export function updateSoundSettings(patch: Partial<SoundSettings>): void {
  const wasEnabled = settings.enabled;
  settings = {
    enabled: patch.enabled !== undefined ? Boolean(patch.enabled) : settings.enabled,
    ambience: patch.ambience !== undefined ? Boolean(patch.ambience) : settings.ambience,
    music: patch.music !== undefined ? Boolean(patch.music) : settings.music,
    volume: patch.volume !== undefined ? clamp01(patch.volume) : settings.volume,
    ambienceVolume:
      patch.ambienceVolume !== undefined ? clamp01(patch.ambienceVolume) : settings.ambienceVolume,
    musicVolume:
      patch.musicVolume !== undefined ? clamp01(patch.musicVolume) : settings.musicVolume,
    sfxVolume: patch.sfxVolume !== undefined ? clamp01(patch.sfxVolume) : settings.sfxVolume,
    eventsVolume:
      patch.eventsVolume !== undefined ? clamp01(patch.eventsVolume) : settings.eventsVolume,
    muteStingsInFastForward:
      patch.muteStingsInFastForward !== undefined
        ? Boolean(patch.muteStingsInFastForward)
        : settings.muteStingsInFastForward,
  };
  saveSettings(settings);

  if (settings.enabled) {
    const audio = ensureContext();
    if (audio) {
      syncBusGains(0.06);
      if (audio.state === 'suspended' && !document.hidden) {
        void audio.resume().catch(() => {});
      }
    }
    syncAmbience();
    syncMusicPlayback();
    if (!wasEnabled) {
      playSfx('click', { force: true });
    }
  } else {
    stopAmbienceNodes();
    pauseMusicDecks();
    if (ctx && masterGain) {
      masterGain.gain.setTargetAtTime(0, ctx.currentTime, 0.04);
      if (ctx.state === 'running') {
        void ctx.suspend().catch(() => {});
      }
    }
  }

  notify();
}

export function setMusicMood(mood: MusicMood): void {
  if (mood === currentMusicMood) return;
  currentMusicMood = mood;
  if (settings.enabled && settings.music) {
    startNextMusicTrack(mood, false);
  }
}

export function skipMusicTrack(): void {
  if (!settings.enabled || !settings.music || getAllTracks().length === 0) return;
  startNextMusicTrack(currentMusicMood, true);
}

export function playMusicTrackById(id: string): void {
  const target = getAllTracks().find((t) => t.id === id);
  if (!target) return;
  failedTrackIds.delete(id);
  currentMusicMood = target.mood;
  if (!settings.enabled || !settings.music) {
    updateSoundSettings({ enabled: true, music: true });
  }
  startNextMusicTrack(target.mood, true, target);
}

export function setUploadedSoundtracks(tracks: SoundtrackTrack[]): void {
  uploadedTracks = tracks;
  failedTrackIds.clear();
  const validIds = new Set(getAllTracks().map((t) => t.id));
  if (musicDecks) {
    for (const deck of musicDecks) {
      if (deck.track && !validIds.has(deck.track.id)) {
        deck.el.pause();
        deck.el.removeAttribute('src');
        deck.el.load();
        deck.track = null;
      }
    }
  }
  if (nowPlayingTrack && !validIds.has(nowPlayingTrack.id)) {
    nowPlayingTrack = null;
    notifyNowPlaying();
  }
  notifySoundtrackCount();
  syncMusicPlayback();
}

export async function hydrateUploadedSoundtracks(): Promise<void> {
  if (uploadedSoundtracksHydrated || typeof window === 'undefined') return;
  uploadedSoundtracksHydrated = true;
  try {
    const { loadUploadedSoundtracks } = await import('./soundtrackStore');
    const loaded = await loadUploadedSoundtracks();
    if (loaded.length > 0) {
      setUploadedSoundtracks(loaded.map((entry) => entry.track));
    }
  } catch {
    // IndexedDB unavailable or blocked; keep manifest-only playback
  }
}

export function getNowPlayingTrack(): SoundtrackTrack | null {
  return nowPlayingTrack;
}

export function getSoundtrackCount(): number {
  return getAllTracks().length;
}

export function useSoundtrackCount(): number {
  const [count, setCount] = useState<number>(() => getSoundtrackCount());
  useEffect(() => {
    const listener = (next: number) => setCount(next);
    soundtrackCountListeners.add(listener);
    return () => {
      soundtrackCountListeners.delete(listener);
    };
  }, []);
  return count;
}

export function useNowPlayingTrack(): SoundtrackTrack | null {
  const [track, setTrack] = useState<SoundtrackTrack | null>(() => getNowPlayingTrack());
  useEffect(() => {
    const listener = (next: SoundtrackTrack | null) => setTrack(next);
    nowPlayingListeners.add(listener);
    return () => {
      nowPlayingListeners.delete(listener);
    };
  }, []);
  return track;
}

export function toggleSoundEnabled(): boolean {
  const next = !settings.enabled;
  updateSoundSettings({ enabled: next });
  return next;
}

export function setAmbientScene(scene: AmbienceScene, season?: Season): void {
  const sceneChanged = scene !== currentScene;
  const seasonChanged = season !== undefined && season !== currentSeason;
  currentScene = scene;
  if (season) currentSeason = season;
  if (!settings.enabled || !settings.ambience) return;
  if (sceneChanged || (seasonChanged && scene === 'map')) {
    syncAmbience();
  }
}

export type MapAmbienceZone = 'overview' | 'ocean' | 'city' | 'mountain' | 'siege' | 'land';

/** Debounced camera-settled map ambience hint (never called per animation frame). */
export function setMapAmbienceContext(next: {
  zoomNorm: number;
  zone: MapAmbienceZone;
}): void {
  const clampedZoom = clamp01(next.zoomNorm);
  const changed =
    next.zone !== currentMapZone || Math.abs(clampedZoom - currentMapZoomNorm) > 0.08;
  currentMapZone = next.zone;
  currentMapZoomNorm = clampedZoom;
  if (changed && currentScene === 'map' && settings.enabled && settings.ambience) {
    syncAmbience();
  }
}

/** Update lightweight runtime context hints without touching the simulation loop. */
export function setAudioRuntimeState(state: {
  isFastForward?: boolean;
  isOverlayMuffled?: boolean;
}): void {
  if (typeof state.isFastForward === 'boolean') {
    isFastForwardMode = state.isFastForward;
  }
  if (typeof state.isOverlayMuffled === 'boolean' && state.isOverlayMuffled !== isOverlayMuffled) {
    isOverlayMuffled = state.isOverlayMuffled;
    syncBusGains(0.28);
    if (currentScene === 'map' && settings.enabled && settings.ambience) {
      syncAmbience();
    }
  }
}

function createOutputNode(
  audio: AudioContext,
  bus: GainNode,
  pan?: number
): { target: AudioNode; cleanup: () => void } {
  if (pan && typeof audio.createStereoPanner === 'function') {
    const panner = audio.createStereoPanner();
    panner.pan.value = clamp(pan, -0.38, 0.38);
    panner.connect(bus);
    return {
      target: panner,
      cleanup: () => {
        try {
          panner.disconnect();
        } catch {
          // Ignore disconnect errors
        }
      },
    };
  }
  return { target: bus, cleanup: () => {} };
}

function scheduleVoiceRelease(isEvent: boolean, ms: number, cleanup: () => void): void {
  if (typeof window === 'undefined') return;
  window.setTimeout(() => {
    if (isEvent) {
      activeEventVoices = Math.max(0, activeEventVoices - 1);
    } else {
      activeSfxVoices = Math.max(0, activeSfxVoices - 1);
    }
    cleanup();
  }, Math.max(60, Math.ceil(ms)));
}

export function playSfx(id: SfxId, options?: PlaySfxOptions): void {
  if (!settings.enabled || typeof window === 'undefined' || document.hidden) return;
  const isEvent = EVENT_STING_IDS.has(id);
  const busVolume = isEvent ? settings.eventsVolume : settings.sfxVolume;
  if (!options?.force && busVolume <= 0.001) return;

  if (isEvent && isFastForwardMode && settings.muteStingsInFastForward && !options?.force) {
    return;
  }

  const nowMs = performance.now();
  const minCooldown = SFX_COOLDOWN_MS[id] ?? 180;
  if (!options?.force && nowMs - (lastSfxAt[id] ?? 0) < minCooldown) return;

  // Enforce strict voice caps so overlapping notifications never muddy or spike CPU
  if (isEvent && activeEventVoices >= MAX_CONCURRENT_EVENTS && !options?.force) return;
  if (!isEvent && activeSfxVoices >= MAX_CONCURRENT_SFX) return;

  const audio = ensureContext();
  if (!audio || !sfxBus || !eventBus) return;
  lastSfxAt[id] = nowMs;

  const now = audio.currentTime;
  const pitch = semitoneRatio(options?.semitones) * (isEvent ? 1 : jitter(0.04));
  const amp = isEvent ? 1 : jitter(0.1);
  const { target: dest, cleanup } = createOutputNode(audio, isEvent ? eventBus : sfxBus, options?.pan);

  if (isEvent) {
    activeEventVoices++;
  } else {
    activeSfxVoices++;
  }

  let releaseMs = 250;

  switch (id) {
    case 'click': {
      const osc = audio.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(340 * pitch, now);
      osc.frequency.exponentialRampToValueAtTime(140 * pitch, now + 0.032);
      const gain = audio.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.11 * amp, now + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.038);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(now);
      osc.stop(now + 0.045);
      releaseMs = 70;
      break;
    }

    case 'latch': {
      const dir = options?.direction ?? 'up';
      const startFreq = dir === 'up' ? 280 : 420;
      const endFreq = dir === 'up' ? 430 : 250;
      const osc = audio.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(startFreq * pitch, now);
      osc.frequency.exponentialRampToValueAtTime(endFreq * pitch, now + 0.045);
      const gain = audio.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.1 * amp, now + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(now);
      osc.stop(now + 0.065);
      releaseMs = 95;
      break;
    }

    case 'parchment': {
      if (!noiseBuffer) break;
      const src = audio.createBufferSource();
      src.buffer = noiseBuffer;
      const filter = audio.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(920 * pitch, now);
      filter.frequency.exponentialRampToValueAtTime(1650 * pitch, now + 0.14);
      filter.Q.value = 1.1;
      const gain = audio.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.12 * amp, now + 0.035);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.19);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(dest);
      src.start(now, Math.random() * 1.1, 0.22);
      releaseMs = 240;
      break;
    }

    case 'whoosh': {
      if (!noiseBuffer) break;
      const src = audio.createBufferSource();
      src.buffer = noiseBuffer;
      const filter = audio.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(300 * pitch, now);
      filter.frequency.exponentialRampToValueAtTime(900 * pitch, now + 0.09);
      filter.frequency.exponentialRampToValueAtTime(260 * pitch, now + 0.22);
      filter.Q.value = 1.4;
      const gain = audio.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.11 * amp, now + 0.075);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(dest);
      src.start(now, Math.random() * 1.0, 0.26);
      releaseMs = 280;
      break;
    }

    case 'coin': {
      [
        { freq: 2480, delay: 0, peak: 0.055, decay: 0.11 },
        { freq: 3120, delay: 0.038, peak: 0.042, decay: 0.13 },
      ].forEach(({ freq, delay, peak, decay }) => {
        const osc = audio.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq * pitch, now + delay);
        const gain = audio.createGain();
        gain.gain.setValueAtTime(0.0001, now + delay);
        gain.gain.linearRampToValueAtTime(peak * amp, now + delay + 0.004);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + decay);
        osc.connect(gain);
        gain.connect(dest);
        osc.start(now + delay);
        osc.stop(now + delay + decay + 0.02);
      });
      releaseMs = 210;
      break;
    }

    case 'gavel': {
      const osc = audio.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(185 * pitch, now);
      osc.frequency.exponentialRampToValueAtTime(68 * pitch, now + 0.09);
      const gain = audio.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.24 * amp, now + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(now);
      osc.stop(now + 0.14);

      if (noiseBuffer) {
        const tap = audio.createBufferSource();
        tap.buffer = noiseBuffer;
        const filter = audio.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = 980;
        filter.Q.value = 2.6;
        const tGain = audio.createGain();
        tGain.gain.setValueAtTime(0.0001, now);
        tGain.gain.linearRampToValueAtTime(0.08 * amp, now + 0.003);
        tGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.032);
        tap.connect(filter);
        filter.connect(tGain);
        tGain.connect(dest);
        tap.start(now, Math.random(), 0.045);
      }
      releaseMs = 170;
      break;
    }

    case 'seal': {
      const osc = audio.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(132 * pitch, now);
      osc.frequency.exponentialRampToValueAtTime(48 * pitch, now + 0.13);
      const gain = audio.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.28 * amp, now + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.17);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(now);
      osc.stop(now + 0.19);

      if (noiseBuffer) {
        const snap = audio.createBufferSource();
        snap.buffer = noiseBuffer;
        const filter = audio.createBiquadFilter();
        filter.type = 'highpass';
        filter.frequency.value = 1200;
        const sGain = audio.createGain();
        sGain.gain.setValueAtTime(0.0001, now);
        sGain.gain.linearRampToValueAtTime(0.08 * amp, now + 0.005);
        sGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
        snap.connect(filter);
        filter.connect(sGain);
        sGain.connect(dest);
        snap.start(now, Math.random(), 0.08);
      }
      releaseMs = 220;
      break;
    }

    case 'dice': {
      [0, 0.075, 0.135].forEach((offset, idx) => {
        const osc = audio.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime((520 + idx * 90) * pitch, now + offset);
        osc.frequency.exponentialRampToValueAtTime(210 * pitch, now + offset + 0.028);
        const gain = audio.createGain();
        gain.gain.setValueAtTime(0.0001, now + offset);
        gain.gain.linearRampToValueAtTime((0.09 - idx * 0.018) * amp, now + offset + 0.003);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.036);
        osc.connect(gain);
        gain.connect(dest);
        osc.start(now + offset);
        osc.stop(now + offset + 0.042);
      });
      releaseMs = 210;
      break;
    }

    case 'bell': {
      duckAmbience(1300);
      const partials = [
        { freq: 392, gain: 0.14, decay: 1.5 },
        { freq: 784, gain: 0.055, decay: 0.9 },
        { freq: 587.3, gain: 0.035, decay: 1.1 },
      ];
      partials.forEach(({ freq, gain: peak, decay }) => {
        const osc = audio.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq * pitch, now);
        const gain = audio.createGain();
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(peak, now + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + decay);
        osc.connect(gain);
        gain.connect(dest);
        osc.start(now);
        osc.stop(now + decay + 0.05);
      });
      releaseMs = 1600;
      break;
    }

    case 'siege_bell': {
      duckAmbience(1500);
      const partials = [
        { freq: 196, gain: 0.16, decay: 1.75 },
        { freq: 233.1, gain: 0.045, decay: 1.25 },
        { freq: 392, gain: 0.05, decay: 1.0 },
      ];
      partials.forEach(({ freq, gain: peak, decay }) => {
        const osc = audio.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq * pitch, now);
        const gain = audio.createGain();
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(peak, now + 0.018);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + decay);
        osc.connect(gain);
        gain.connect(dest);
        osc.start(now);
        osc.stop(now + decay + 0.05);
      });
      releaseMs = 1850;
      break;
    }

    case 'horn': {
      duckAmbience(1400);
      const freqs = [110, 164.8];
      freqs.forEach((freq, i) => {
        const osc = audio.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq * 0.985 * pitch, now);
        osc.frequency.linearRampToValueAtTime(freq * pitch, now + 0.12);
        const filter = audio.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(340, now);
        filter.frequency.linearRampToValueAtTime(520, now + 0.25);
        filter.frequency.exponentialRampToValueAtTime(220, now + 1.25);
        const gain = audio.createGain();
        const peak = i === 0 ? 0.14 : 0.085;
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(peak, now + 0.14);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.35);
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(dest);
        osc.start(now);
        osc.stop(now + 1.4);
      });
      releaseMs = 1480;
      break;
    }

    case 'accord': {
      duckAmbience(1600);
      const freqs = [293.7, 440, 493.9]; // D4 + A4 + B4 warm open resolution
      freqs.forEach((freq, i) => {
        const osc = audio.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq * pitch, now + i * 0.055);
        const gain = audio.createGain();
        gain.gain.setValueAtTime(0.0001, now + i * 0.055);
        gain.gain.linearRampToValueAtTime(0.08 - i * 0.015, now + i * 0.055 + 0.07);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.85);
        osc.connect(gain);
        gain.connect(dest);
        osc.start(now + i * 0.055);
        osc.stop(now + 1.95);
      });
      releaseMs = 2000;
      break;
    }

    case 'coronation': {
      duckAmbience(1900);
      const notes = [
        { freq: 146.8, delay: 0, peak: 0.11 },
        { freq: 220, delay: 0.22, peak: 0.095 },
        { freq: 293.7, delay: 0.44, peak: 0.085 },
      ];
      notes.forEach(({ freq, delay, peak }) => {
        const osc = audio.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq * pitch, now + delay);
        const filter = audio.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(780, now + delay);
        const gain = audio.createGain();
        gain.gain.setValueAtTime(0.0001, now + delay);
        gain.gain.linearRampToValueAtTime(peak, now + delay + 0.09);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + 1.95);
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(dest);
        osc.start(now + delay);
        osc.stop(now + delay + 2.05);
      });
      releaseMs = 2500;
      break;
    }

    case 'solemn': {
      duckAmbience(1800);
      const freqs = [146.8, 174.6, 220];
      freqs.forEach((freq, i) => {
        const osc = audio.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq * pitch, now + i * 0.05);
        const gain = audio.createGain();
        gain.gain.setValueAtTime(0.0001, now + i * 0.05);
        gain.gain.linearRampToValueAtTime(0.09, now + i * 0.05 + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.1);
        osc.connect(gain);
        gain.connect(dest);
        osc.start(now + i * 0.05);
        osc.stop(now + 2.2);
      });
      releaseMs = 2250;
      break;
    }

    case 'blight': {
      duckAmbience(1700);
      const osc = audio.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(174.6 * pitch, now);
      osc.frequency.linearRampToValueAtTime(164.8 * pitch, now + 1.5);
      const filter = audio.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 380;
      const gain = audio.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.11, now + 0.18);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.95);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(dest);
      osc.start(now);
      osc.stop(now + 2.05);
      releaseMs = 2100;
      break;
    }

    case 'chime_sacred': {
      duckAmbience(1600);
      [440, 659.3].forEach((freq, i) => {
        const osc = audio.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq * pitch, now + i * 0.09);
        const gain = audio.createGain();
        gain.gain.setValueAtTime(0.0001, now + i * 0.09);
        gain.gain.linearRampToValueAtTime(0.065 - i * 0.015, now + i * 0.09 + 0.06);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.0);
        osc.connect(gain);
        gain.connect(dest);
        osc.start(now + i * 0.09);
        osc.stop(now + 2.1);
      });
      releaseMs = 2150;
      break;
    }
  }

  scheduleVoiceRelease(isEvent, releaseMs, cleanup);
}

/** Deterministic subtle pitch shift (-2 .. +2 semitones) keyed by culture or realm ID. */
export function computeRegionalPitchTint(key?: string): number {
  if (!key) return 0;
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) | 0;
  }
  return ((Math.abs(hash) % 5) - 2);
}

/** Map a world X coordinate into a gentle stereo pan offset (clamped softly by playSfx). */
export function computeWorldPan(x?: number, worldWidth = 1000): number {
  if (typeof x !== 'number' || !Number.isFinite(x) || !Number.isFinite(worldWidth) || worldWidth <= 0) {
    return 0;
  }
  const normalized = (x / worldWidth) * 2 - 1;
  return clamp(normalized * 0.36, -0.36, 0.36);
}

/** Semantic convenience wrapper for map-positioned narrative stings. */
export function playEventSfx(id: SfxId, options?: PlaySfxOptions): void {
  playSfx(id, options);
}

export function useSoundSettings(): SoundSettings {
  const [state, setState] = useState<SoundSettings>(() => getSoundSettings());
  useEffect(() => {
    const listener = (next: SoundSettings) => setState(next);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);
  return state;
}
