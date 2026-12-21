import type { PlacePayload } from './hunt.ts';

/** Her progress through one published hunt, kept in the browser. */
export interface Progress {
  huntId: string;
  unlocked: PlacePayload[];
  finished: boolean;
}

const keyFor = (huntId: string) => `treasure-hunt:progress:${huntId}`;

export function newProgress(huntId: string): Progress {
  return { huntId, unlocked: [], finished: false };
}

function isPayload(value: unknown): value is PlacePayload {
  const p = value as PlacePayload;
  return (
    typeof p === 'object' &&
    p !== null &&
    typeof p.name === 'string' &&
    typeof p.note === 'string' &&
    typeof p.lat === 'number' &&
    typeof p.lng === 'number' &&
    typeof p.nextRiddle === 'string' &&
    typeof p.nextHint === 'string'
  );
}

export function loadProgress(huntId: string, storage: Storage = localStorage): Progress {
  try {
    const raw = storage.getItem(keyFor(huntId));
    if (!raw) return newProgress(huntId);
    const parsed = JSON.parse(raw) as Progress;
    if (parsed.huntId !== huntId || !Array.isArray(parsed.unlocked) || !parsed.unlocked.every(isPayload)) {
      return newProgress(huntId);
    }
    return { huntId, unlocked: parsed.unlocked, finished: parsed.finished === true };
  } catch {
    return newProgress(huntId);
  }
}

export function saveProgress(progress: Progress, storage: Storage = localStorage): void {
  try {
    storage.setItem(keyFor(progress.huntId), JSON.stringify(progress));
  } catch (error) {
    // Private mode or a full disk: the hunt still works, it just won't survive a reload.
    console.warn('Could not save progress', error);
  }
}

export function clearProgress(huntId: string, storage: Storage = localStorage): void {
  storage.removeItem(keyFor(huntId));
}
