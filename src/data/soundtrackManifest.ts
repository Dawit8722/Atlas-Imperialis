// src/data/soundtrackManifest.ts
// Central catalog for streaming RealmSmith soundtrack tracks.
// Drop your .mp3 / .ogg / .m4a files into `public/audio/music/` and list them below.

export type MusicMood = 'title' | 'peace' | 'war' | 'crisis' | 'court';

export interface SoundtrackTrack {
  id: string;
  title: string;
  mood: MusicMood;
  /** Public URL path served from `public/` (e.g. '/audio/music/crown_theme.mp3'). */
  src: string;
  composer?: string;
  license?: string;
  /** Optional smooth gain trim (0..1.5, default 1.0) to normalize loud/quiet masters. */
  gain?: number;
}

/**
 * Add your audio files to `public/audio/music/` and register each track here.
 * Tracks are streamed via HTMLAudioElement routed into soundEngine's musicBus,
 * with dual-deck crossfading, mood selection, and no-repeat shuffle.
 *
 * Example:
 * {
 *   id: 'title_overture',
 *   title: 'Crown of Brass & Parchment',
 *   mood: 'title',
 *   src: '/audio/music/crown_of_brass.mp3',
 *   composer: 'Your Name',
 *   license: 'Original',
 * },
 */
export const SOUNDTRACK_TRACKS: readonly SoundtrackTrack[] = [];
