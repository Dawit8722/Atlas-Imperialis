// src/utils/soundtrackStore.ts
// Lightweight IndexedDB persistence for user-uploaded soundtrack files.
// Blobs stay out of localStorage and stream directly into soundEngine's musicBus via Object URLs.

import type { MusicMood, SoundtrackTrack } from '../data/soundtrackManifest';

export interface UploadedSoundtrackMeta {
  id: string;
  title: string;
  mood: MusicMood;
  mimeType: string;
  size: number;
  addedAt: number;
}

interface StoredTrackRecord extends UploadedSoundtrackMeta {
  blob: Blob;
}

const DB_NAME = 'realmsmith_soundtracks_v1';
const DB_VERSION = 1;
const STORE_NAME = 'tracks';

const objectUrlCache = new Map<string, string>();

function canUseIndexedDB(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open soundtrack database'));
  });
}

function formatTrackTitle(filename: string): string {
  const stem = filename.replace(/\.[^.]+$/, '');
  const cleaned = stem.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'Untitled Track';
  return cleaned.replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function toSoundtrackTrack(rec: StoredTrackRecord): SoundtrackTrack {
  let url = objectUrlCache.get(rec.id);
  if (!url) {
    url = URL.createObjectURL(rec.blob);
    objectUrlCache.set(rec.id, url);
  }
  return {
    id: rec.id,
    title: rec.title,
    mood: rec.mood,
    src: url,
    composer: 'Uploaded',
    license: 'Local',
  };
}

export async function loadUploadedSoundtracks(): Promise<Array<{ track: SoundtrackTrack; meta: UploadedSoundtrackMeta }>> {
  if (!canUseIndexedDB()) return [];
  const db = await openDb();
  try {
    const records = await new Promise<StoredTrackRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as StoredTrackRecord[]) || []);
      req.onerror = () => reject(req.error ?? new Error('Failed to read soundtracks'));
    });
    records.sort((a, b) => a.addedAt - b.addedAt);
    return records.map((rec) => ({
      track: toSoundtrackTrack(rec),
      meta: {
        id: rec.id,
        title: rec.title,
        mood: rec.mood,
        mimeType: rec.mimeType,
        size: rec.size,
        addedAt: rec.addedAt,
      },
    }));
  } finally {
    db.close();
  }
}

export async function saveUploadedSoundtrack(
  file: File,
  mood: MusicMood
): Promise<{ track: SoundtrackTrack; meta: UploadedSoundtrackMeta }> {
  if (!canUseIndexedDB()) {
    throw new Error('Browser storage is unavailable for audio uploads.');
  }
  const id = `upload_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const rec: StoredTrackRecord = {
    id,
    title: formatTrackTitle(file.name),
    mood,
    mimeType: file.type || 'audio/mpeg',
    size: file.size,
    addedAt: Date.now(),
    blob: file,
  };
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(rec);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to save soundtrack'));
    });
  } finally {
    db.close();
  }
  return {
    track: toSoundtrackTrack(rec),
    meta: {
      id: rec.id,
      title: rec.title,
      mood: rec.mood,
      mimeType: rec.mimeType,
      size: rec.size,
      addedAt: rec.addedAt,
    },
  };
}

export async function updateUploadedSoundtrackMood(id: string, mood: MusicMood): Promise<void> {
  if (!canUseIndexedDB()) return;
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(id);
      getReq.onsuccess = () => {
        const rec = getReq.result as StoredTrackRecord | undefined;
        if (!rec) return;
        rec.mood = mood;
        store.put(rec);
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to update track mood'));
    });
  } finally {
    db.close();
  }
}

export async function deleteUploadedSoundtrack(id: string): Promise<void> {
  const url = objectUrlCache.get(id);
  if (url) {
    URL.revokeObjectURL(url);
    objectUrlCache.delete(id);
  }
  if (!canUseIndexedDB()) return;
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to delete soundtrack'));
    });
  } finally {
    db.close();
  }
}
