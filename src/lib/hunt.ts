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
  /** Shown to her once she types the password found here. */
  name: string;
  /** Optional line shown under the name, e.g. where to look. */
  note: string;
  /** The riddle that leads her here. She reads it on her phone. */
  riddle: string;
  /** The password she finds at this place. */
  answer: string;
  /** Comma-separated extra spellings of the password that also count. */
  alsoAccept: string;
  /** Optional hint for the riddle that leads here. */
  hint: string;
}

export interface Draft {
  title: string;
  intro: string;
  /** Shown when she types the password at the last place, where the gift is. */
  finale: string;
  /** In order. The last one is the gift, and her map starts with a big X over it. */
  places: DraftPlace[];
}

/** What she sees once she types the password at a place. */
export interface PlacePayload {
  name: string;
  note: string;
  lat: number;
  lng: number;
  /** The riddle that leads from this place to the next one. Empty on the last place. */
  nextRiddle: string;
  /** Hint for that riddle. */
  nextHint: string;
  /** Only on the last place. */
  finale?: string;
}

/** A spot on the map. */
export interface Point {
  lat: number;
  lng: number;
}

export interface PublishedPlace {
  salt: string;
  /** The place key, wrapped once per accepted password. */
  wraps: Sealed[];
  payload: Sealed;
}

/** The file that gets deployed. Everything after riddle 1 and the X is encrypted. */
export interface PublishedHunt {
  v: 3;
  id: string;
  title: string;
  intro: string;
  /** The big X on her map from the beginning, over the last place, where the gift is. */
  mark: Point;
  /** Riddle 1, which leads to place 1. */
  startRiddle: string;
  startHint: string;
  /** Places, each unlocked by the password found there. */
  count: number;
  iterations: number;
  places: PublishedPlace[];
}

export function emptyDraft(): Draft {
  return {
    // She reads these, so they start in Czech like the rest of her app.
    title: 'Den naplánovaný jen pro tebe',
    intro:
      'Na mapě máš zatím jen křížek. Hádanka tě dovede na první místo a tam najdeš heslo, které odemkne další hádanku. Na konci čeká poklad.',
    finale: 'Našla jsi všechna místa. Tvůj dárek je přímo tady.',
    places: [],
  };
}

const hasSpot = (place: DraftPlace) => Number.isFinite(place.lat) && Number.isFinite(place.lng);

/** Problems that stop a hunt from being published, in plain words. */
export function validateDraft(draft: Draft): string[] {
  if (draft.places.length === 0) return ['Add at least one place to the map.'];
  const problems: string[] = [];
  draft.places.forEach((place, index) => {
    const label = `Place ${index + 1}`;
    if (place.riddle.trim() === '') problems.push(`${label} needs the riddle that leads there.`);
    if (acceptedAnswers(place.answer, place.alsoAccept).length === 0) problems.push(`${label} needs a password.`);
    if (place.name.trim() === '') problems.push(`${label} needs a name she will see.`);
    if (!hasSpot(place)) problems.push(`${label} needs a spot on the map.`);
  });
  return problems;
}

function randomId(): string {
  return toBase64(randomBytes(9)).replace(/\+/g, '-').replace(/\//g, '_');
}

export async function publishHunt(draft: Draft, iterations = KDF_ITERATIONS): Promise<PublishedHunt> {
  const problems = validateDraft(draft);
  if (problems.length > 0) throw new Error(problems.join(' '));

  const stops = draft.places;
  const gift = stops[stops.length - 1];
  const places: PublishedPlace[] = [];
  for (const [index, place] of stops.entries()) {
    const next = stops[index + 1];
    const payload: PlacePayload = {
      name: place.name.trim(),
      note: place.note.trim(),
      lat: place.lat,
      lng: place.lng,
      nextRiddle: next ? next.riddle.trim() : '',
      nextHint: next ? next.hint.trim() : '',
    };
    if (!next) payload.finale = draft.finale.trim();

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
    v: 3,
    id: randomId(),
    title: draft.title.trim(),
    intro: draft.intro.trim(),
    mark: { lat: gift.lat, lng: gift.lng },
    startRiddle: stops[0].riddle.trim(),
    startHint: stops[0].hint.trim(),
    count: places.length,
    iterations,
    places,
  };
}

/** Returns the unlocked place, or null when the password is wrong. */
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

function isPoint(value: unknown): value is Point {
  const p = value as Point;
  return typeof p === 'object' && p !== null && Number.isFinite(p.lat) && Number.isFinite(p.lng);
}

export function isPublishedHunt(value: unknown): value is PublishedHunt {
  const h = value as PublishedHunt;
  return (
    typeof h === 'object' &&
    h !== null &&
    h.v === 3 &&
    typeof h.id === 'string' &&
    typeof h.title === 'string' &&
    typeof h.intro === 'string' &&
    isPoint(h.mark) &&
    typeof h.startRiddle === 'string' &&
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
