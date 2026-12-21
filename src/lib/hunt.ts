import { acceptedAnswers, normalizeAnswer } from './answer.ts';
import {
  KDF_ITERATIONS,
  type Sealed,
  decodeText,
  deriveAnswerKey,
  encodeText,
  fromBase64,
  importContentKey,
  randomBytes,
  seal,
  toBase64,
  unseal,
} from './crypto.ts';

/** One place as you edit it. Lives only on your computer. */
export interface DraftPlace {
  id: string;
  lat: number;
  lng: number;
  /** Shown to her when the place unlocks. */
  name: string;
  /** Optional line shown under the name, e.g. where to look. */
  note: string;
  /** The riddle that unlocks this place. Printed, never published. */
  riddle: string;
  answer: string;
  /** Comma-separated extra answers that also unlock the place. */
  alsoAccept: string;
  /** Hint for the riddle that unlocks this place. */
  hint: string;
}

export interface Draft {
  title: string;
  intro: string;
  /** Shown when she finds the gift at the last place. */
  finale: string;
  places: DraftPlace[];
}

/** What she sees once a place unlocks. */
export interface PlacePayload {
  name: string;
  note: string;
  lat: number;
  lng: number;
  /** Hint for the riddle waiting at this place (unlocks the next one). */
  nextHint: string;
  /** Only on the last place. */
  finale?: string;
}

export interface PublishedPlace {
  salt: string;
  /** The place key, wrapped once per accepted answer. */
  wraps: Sealed[];
  payload: Sealed;
}

/** The file that gets deployed. Everything about a place is encrypted. */
export interface PublishedHunt {
  v: 1;
  id: string;
  title: string;
  intro: string;
  count: number;
  /** Hint for the riddle on her start card. */
  startHint: string;
  iterations: number;
  places: PublishedPlace[];
}

export function emptyDraft(): Draft {
  return {
    // She reads these, so they start in Czech like the rest of her app.
    title: 'Den naplánovaný jen pro tebe',
    intro:
      'Každá vyřešená hádanka ti na mapě odemkne další místo a tam na tebe čeká další hádanka. Na posledním místě najdeš dárek.',
    finale: 'Našla jsi všechna místa. Tvůj dárek je přímo tady.',
    places: [],
  };
}

/** Problems that stop a hunt from being published, in plain words. */
export function validateDraft(draft: Draft): string[] {
  const problems: string[] = [];
  if (draft.places.length === 0) problems.push('Add at least one place to the map.');
  draft.places.forEach((place, index) => {
    const label = `Place ${index + 1}`;
    if (acceptedAnswers(place.answer, place.alsoAccept).length === 0) {
      problems.push(`${label} needs an answer.`);
    }
    if (place.name.trim() === '') problems.push(`${label} needs a name she will see.`);
    if (!Number.isFinite(place.lat) || !Number.isFinite(place.lng)) {
      problems.push(`${label} needs a spot on the map.`);
    }
  });
  return problems;
}

function randomId(): string {
  return toBase64(randomBytes(9)).replace(/\+/g, '-').replace(/\//g, '_');
}

export async function publishHunt(draft: Draft, iterations = KDF_ITERATIONS): Promise<PublishedHunt> {
  const problems = validateDraft(draft);
  if (problems.length > 0) throw new Error(problems.join(' '));

  const places: PublishedPlace[] = [];
  for (const [index, place] of draft.places.entries()) {
    const isLast = index === draft.places.length - 1;
    const payload: PlacePayload = {
      name: place.name.trim(),
      note: place.note.trim(),
      lat: place.lat,
      lng: place.lng,
      nextHint: isLast ? '' : draft.places[index + 1].hint.trim(),
    };
    if (isLast) payload.finale = draft.finale.trim();

    const salt = randomBytes(16);
    const contentKeyRaw = randomBytes(32);
    const contentKey = await importContentKey(contentKeyRaw);
    const wraps: Sealed[] = [];
    for (const answer of acceptedAnswers(place.answer, place.alsoAccept)) {
      const answerKey = await deriveAnswerKey(answer, salt, iterations);
      wraps.push(await seal(answerKey, contentKeyRaw));
    }
    places.push({
      salt: toBase64(salt),
      wraps,
      payload: await seal(contentKey, encodeText(JSON.stringify(payload))),
    });
  }

  return {
    v: 1,
    id: randomId(),
    title: draft.title.trim(),
    intro: draft.intro.trim(),
    count: places.length,
    startHint: draft.places[0].hint.trim(),
    iterations,
    places,
  };
}

/** Returns the unlocked place, or null when the answer is wrong. */
export async function unlockPlace(
  hunt: PublishedHunt,
  index: number,
  answer: string,
): Promise<PlacePayload | null> {
  const place = hunt.places[index];
  const normalized = normalizeAnswer(answer);
  if (!place || normalized === '') return null;

  const answerKey = await deriveAnswerKey(normalized, fromBase64(place.salt), hunt.iterations);
  for (const wrap of place.wraps) {
    const contentKeyRaw = await unseal(answerKey, wrap);
    if (!contentKeyRaw) continue;
    const contentKey = await importContentKey(contentKeyRaw);
    const data = await unseal(contentKey, place.payload);
    if (data) return JSON.parse(decodeText(data)) as PlacePayload;
  }
  return null;
}

function isSealed(value: unknown): value is Sealed {
  const v = value as Sealed;
  return typeof v === 'object' && v !== null && typeof v.iv === 'string' && typeof v.ct === 'string';
}

export function isPublishedHunt(value: unknown): value is PublishedHunt {
  const h = value as PublishedHunt;
  return (
    typeof h === 'object' &&
    h !== null &&
    h.v === 1 &&
    typeof h.id === 'string' &&
    typeof h.title === 'string' &&
    typeof h.intro === 'string' &&
    typeof h.startHint === 'string' &&
    typeof h.iterations === 'number' &&
    Array.isArray(h.places) &&
    h.places.length > 0 &&
    h.count === h.places.length &&
    h.places.every(
      (p) => typeof p.salt === 'string' && Array.isArray(p.wraps) && p.wraps.every(isSealed) && isSealed(p.payload),
    )
  );
}
