import { describe, expect, it } from 'vitest';
import { demoDraft } from '../src/editor/demo.ts';
import { type Draft, isPublishedHunt, publishHunt, unlockPlace, validateDraft } from '../src/lib/hunt.ts';

// Low iteration count keeps the tests fast; the real default is much higher.
const FAST = 1_000;

function twoPlaceDraft(): Draft {
  return {
    title: 'Test hunt',
    intro: 'Intro',
    finale: 'You made it.',
    places: [
      { id: 'a', lat: 50, lng: 14, name: 'First', note: 'Look left', riddle: 'r1', answer: 'Latte', alsoAccept: '', hint: 'drink' },
      { id: 'b', lat: 51, lng: 15, name: 'Gift', note: '', riddle: 'r2', answer: 'Řeka', alsoAccept: 'river, stream', hint: 'water' },
    ],
  };
}

describe('validateDraft', () => {
  it('accepts a complete draft', () => {
    expect(validateDraft(twoPlaceDraft())).toEqual([]);
    expect(validateDraft(demoDraft())).toEqual([]);
  });

  it('asks for at least one place', () => {
    expect(validateDraft({ ...twoPlaceDraft(), places: [] })).toEqual(['Add at least one place to the map.']);
  });

  it('names each missing piece', () => {
    const draft = twoPlaceDraft();
    draft.places[1].answer = ' ';
    draft.places[1].alsoAccept = '';
    draft.places[1].name = '';
    expect(validateDraft(draft)).toEqual(['Place 2 needs an answer.', 'Place 2 needs a name she will see.']);
  });

  it('accepts an answer given only as an alternative', () => {
    const draft = twoPlaceDraft();
    draft.places[0].answer = '';
    draft.places[0].alsoAccept = 'coffee';
    expect(validateDraft(draft)).toEqual([]);
  });
});

describe('publishHunt and unlockPlace', () => {
  it('unlocks each place with its answer, in a chain', async () => {
    const hunt = await publishHunt(twoPlaceDraft(), FAST);
    expect(hunt.count).toBe(2);
    expect(hunt.startHint).toBe('drink');

    const first = await unlockPlace(hunt, 0, 'latte');
    expect(first).toEqual({ name: 'First', note: 'Look left', lat: 50, lng: 14, nextHint: 'water' });

    const last = await unlockPlace(hunt, 1, 'reka');
    expect(last?.name).toBe('Gift');
    expect(last?.finale).toBe('You made it.');
    expect(last?.nextHint).toBe('');
  });

  it('ignores case, spaces and accents when unlocking', async () => {
    const hunt = await publishHunt(twoPlaceDraft(), FAST);
    expect(await unlockPlace(hunt, 0, '  LATTE ')).not.toBeNull();
    expect(await unlockPlace(hunt, 1, 'ŘEKA')).not.toBeNull();
  });

  it('accepts the alternative answers', async () => {
    const hunt = await publishHunt(twoPlaceDraft(), FAST);
    expect((await unlockPlace(hunt, 1, 'River'))?.name).toBe('Gift');
    expect((await unlockPlace(hunt, 1, 'stream'))?.name).toBe('Gift');
  });

  it('rejects wrong, empty and out-of-range answers', async () => {
    const hunt = await publishHunt(twoPlaceDraft(), FAST);
    expect(await unlockPlace(hunt, 0, 'espresso')).toBeNull();
    expect(await unlockPlace(hunt, 0, '')).toBeNull();
    expect(await unlockPlace(hunt, 1, 'latte')).toBeNull();
    expect(await unlockPlace(hunt, 5, 'latte')).toBeNull();
  });

  it('rejects a tampered payload', async () => {
    const hunt = await publishHunt(twoPlaceDraft(), FAST);
    const ct = hunt.places[0].payload.ct;
    hunt.places[0].payload.ct = (ct[0] === 'A' ? 'B' : 'A') + ct.slice(1);
    expect(await unlockPlace(hunt, 0, 'latte')).toBeNull();
  });

  it('keeps names, notes, answers, riddles and coordinates out of the published file', async () => {
    const draft = demoDraft();
    const json = JSON.stringify(await publishHunt(draft, FAST));
    for (const place of draft.places) {
      expect(json).not.toContain(place.name);
      expect(json).not.toContain(place.riddle);
      expect(json).not.toContain(place.note);
      expect(json).not.toContain(String(place.lat));
      expect(json.toLowerCase()).not.toContain(`"${place.answer}"`);
    }
    expect(json).not.toContain(draft.finale);
  });

  it('plays the whole demo hunt', async () => {
    const draft = demoDraft();
    const hunt = await publishHunt(draft, FAST);
    for (const [index, place] of draft.places.entries()) {
      const unlocked = await unlockPlace(hunt, index, place.answer);
      expect(unlocked?.name).toBe(place.name);
      expect(unlocked?.nextHint).toBe(draft.places[index + 1]?.hint ?? '');
    }
  });

  it('refuses to publish an incomplete draft', async () => {
    await expect(publishHunt({ ...twoPlaceDraft(), places: [] }, FAST)).rejects.toThrow('Add at least one place');
  });

  it('gives every publish a new id and new ciphertext', async () => {
    const a = await publishHunt(twoPlaceDraft(), FAST);
    const b = await publishHunt(twoPlaceDraft(), FAST);
    expect(a.id).not.toBe(b.id);
    expect(a.places[0].payload.ct).not.toBe(b.places[0].payload.ct);
  });
});

describe('isPublishedHunt', () => {
  it('accepts a published hunt', async () => {
    expect(isPublishedHunt(await publishHunt(twoPlaceDraft(), FAST))).toBe(true);
  });

  it('rejects other data', () => {
    expect(isPublishedHunt(null)).toBe(false);
    expect(isPublishedHunt({})).toBe(false);
    expect(isPublishedHunt(twoPlaceDraft())).toBe(false);
  });
});
