import { AudioGenerationRecord, VoicePersona } from '../types/voice';

const CUSTOM_VOICES_KEY = 'cadence_custom_voices_v1';
const THEME_KEY = 'cadence_theme_v1';
const HISTORY_META_KEY = 'cadence_history_meta_v1';

const DB_NAME = 'cadence_studio_db';
const DB_VERSION = 1;
const AUDIO_STORE = 'audio_takes';

function openAudioDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(AUDIO_STORE)) {
        db.createObjectStore(AUDIO_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
}

export function loadThemePreference(): 'light' | 'dark' {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // ignore
  }
  return 'light';
}

export function saveThemePreference(theme: 'light' | 'dark'): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // ignore
  }
}

export function loadCustomVoices(): VoicePersona[] {
  try {
    const raw = localStorage.getItem(CUSTOM_VOICES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomVoices(voices: VoicePersona[]): void {
  try {
    localStorage.setItem(CUSTOM_VOICES_KEY, JSON.stringify(voices));
  } catch {
    // ignore
  }
}

export async function saveAudioRecord(record: AudioGenerationRecord): Promise<void> {
  // Store full record (including audioBase64) in IndexedDB so large WAVs persist cleanly
  try {
    const db = await openAudioDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(AUDIO_STORE, 'readwrite');
      tx.objectStore(AUDIO_STORE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Fallback metadata-only in localStorage if IndexedDB is blocked
    try {
      const existing = loadHistoryMetadataFallback();
      const { audioBase64: _omit, ...metaOnly } = record;
      const next = [metaOnly, ...existing.filter((r) => r.id !== record.id)].slice(0, 40);
      localStorage.setItem(HISTORY_META_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }
}

function loadHistoryMetadataFallback(): AudioGenerationRecord[] {
  try {
    const raw = localStorage.getItem(HISTORY_META_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function loadAllAudioRecords(): Promise<AudioGenerationRecord[]> {
  try {
    const db = await openAudioDb();
    const rows = await new Promise<AudioGenerationRecord[]>((resolve, reject) => {
      const tx = db.transaction(AUDIO_STORE, 'readonly');
      const req = tx.objectStore(AUDIO_STORE).getAll();
      req.onsuccess = () => resolve((req.result as AudioGenerationRecord[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return rows.sort((a, b) => b.createdAt - a.createdAt);
  } catch {
    return loadHistoryMetadataFallback();
  }
}

export async function deleteAudioRecord(id: string): Promise<void> {
  try {
    const db = await openAudioDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(AUDIO_STORE, 'readwrite');
      tx.objectStore(AUDIO_STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    try {
      const existing = loadHistoryMetadataFallback();
      localStorage.setItem(HISTORY_META_KEY, JSON.stringify(existing.filter((r) => r.id !== id)));
    } catch {
      // ignore
    }
  }
}

export function base64ToBlobUrl(base64: string, mimeType = 'audio/wav'): string {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType });
  return URL.createObjectURL(blob);
}

export function downloadAudioBase64(base64: string, filename: string, mimeType = 'audio/wav'): void {
  const url = base64ToBlobUrl(base64, mimeType);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}
