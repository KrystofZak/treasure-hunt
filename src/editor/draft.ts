import { type Draft, type DraftPlace, emptyDraft } from '../lib/hunt.ts';
import { DRAFT_KEY } from '../lib/keys.ts';

function isPlace(value: unknown): value is DraftPlace {
  const p = value as DraftPlace;
  return (
    typeof p === 'object' &&
    p !== null &&
    typeof p.id === 'string' &&
    typeof p.lat === 'number' &&
    typeof p.lng === 'number' &&
    ['name', 'note', 'riddle', 'answer', 'alsoAccept', 'hint'].every(
      (key) => typeof (p as unknown as Record<string, unknown>)[key] === 'string',
    )
  );
}

export function isDraft(value: unknown): value is Draft {
  const d = value as Draft;
  return (
    typeof d === 'object' &&
    d !== null &&
    typeof d.title === 'string' &&
    typeof d.intro === 'string' &&
    typeof d.finale === 'string' &&
    Array.isArray(d.places) &&
    d.places.every(isPlace)
  );
}

export function loadDraft(): Draft {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (isDraft(parsed)) return parsed;
    }
  } catch (error) {
    console.warn('Could not read the saved draft', error);
  }
  return emptyDraft();
}

/** Returns false when the browser refused to save (private mode, full disk). */
export function saveDraft(draft: Draft): boolean {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    return true;
  } catch (error) {
    console.error('Could not save the draft', error);
    return false;
  }
}

/** Walking distance along the route as the crow flies, in kilometres. */
export function routeLengthKm(places: Pick<DraftPlace, 'lat' | 'lng'>[]): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  let total = 0;
  for (let i = 1; i < places.length; i++) {
    const a = places[i - 1];
    const b = places[i];
    const dLat = toRad(b.lat - a.lat);
    const dLng = toRad(b.lng - a.lng);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
    total += 2 * 6371 * Math.asin(Math.sqrt(h));
  }
  return total;
}

export function newPlaceId(): string {
  return `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}
