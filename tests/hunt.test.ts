import { describe, expect, it } from 'vitest';
import { demoDraft } from '../src/editor/demo.ts';
import { type Draft, isPublishedHunt, publishHunt, unlockPlace, validateDraft } from '../src/lib/hunt.ts';

// Low iteration count keeps the tests fast; the real default is much higher.
const FAST = 1_000;

/** A start and two places: riddle 1 leads to "First", riddle 2 to "Gift". */
function smallDraft(): Draft {
  return {
    title: 'Test hunt',
    intro: 'Intro',
    finale: 'You made it.',
    places: [
      { id: 's', lat: 49, lng: 13, name: 'Park gate', note: 'Begin here', riddle: '', answer: '', alsoAccept: '', hint: '' },
      { id: 'a', lat: 50, lng: 14, name: 'First', note: 'Look left', riddle: 'r1\nline two', answer: 'Latte', alsoAccept: '', hint: 'drink' },
      { id: 'b', lat: 51, lng: 15, name: 'Gift', note: '', riddle: 'r2', answer: 'Řeka', alsoAccept: 'river, stream', hint: 'water' },
    ],
  };
}

describe('validateDraft', () => {
  it('accepts a complete draft, where the start needs no riddle or password', () => {
    expect(validateDraft(smallDraft())).toEqual([]);
    expect(validateDraft(demoDraft())).toEqual([]);
  });

  it('asks for a start and a place after it', () => {
    expect(validateDraft({ ...smallDraft(), places: [] })).toEqual(['Add the start and at least one place to the map.']);
    expect(validateDraft({ ...smallDraft(), places: smallDraft().places.slice(0, 1) })).toEqual([
      'Add at least one place after the start.',
    ]);
  });

  it('names each missing piece, numbering places after the start', () => {
    const draft = smallDraft();
    draft.places[0].name = '';
    draft.places[2].riddle = ' ';
    draft.places[2].answer = ' ';
    draft.places[2].alsoAccept = '';
    draft.places[2].name = '';
    expect(validateDraft(draft)).toEqual([
      'The start needs a name she will see.',
      'Place 2 needs the riddle that leads there.',
      'Place 2 needs a password.',
      'Place 2 needs a name she will see.',
    ]);
  });

  it('accepts a password given only as an alternative', () => {
    const draft = smallDraft();
    draft.places[1].answer = '';
    draft.places[1].alsoAccept = 'coffee';
    expect(validateDraft(draft)).toEqual([]);
  });
});

describe('publishHunt and unlockPlace', () => {
  it('shows the start and riddle 1, then each password unlocks the next riddle', async () => {
    const hunt = await publishHunt(smallDraft(), FAST);
    expect(hunt.count).toBe(2);
    expect(hunt.start).toEqual({ name: 'Park gate', note: 'Begin here', lat: 49, lng: 13 });
    expect(hunt.startRiddle).toBe('r1\nline two');
    expect(hunt.startHint).toBe('drink');

    const first = await unlockPlace(hunt, 0, 'latte');
    expect(first).toEqual({ name: 'First', note: 'Look left', lat: 50, lng: 14, nextRiddle: 'r2', nextHint: 'water' });

    const last = await unlockPlace(hunt, 1, 'reka');
    expect(last?.name).toBe('Gift');
    expect(last?.finale).toBe('You made it.');
    expect(last?.nextRiddle).toBe('');
    expect(last?.nextHint).toBe('');
  });

  it('ignores case, spaces and accents when unlocking', async () => {
    const hunt = await publishHunt(smallDraft(), FAST);
    expect(await unlockPlace(hunt, 0, '  LATTE ')).not.toBeNull();
    expect(await unlockPlace(hunt, 1, 'ŘEKA')).not.toBeNull();
  });

  it('accepts the alternative passwords', async () => {
    const hunt = await publishHunt(smallDraft(), FAST);
    expect((await unlockPlace(hunt, 1, 'River'))?.name).toBe('Gift');
    expect((await unlockPlace(hunt, 1, 'stream'))?.name).toBe('Gift');
  });

  it('accepts number passwords', async () => {
    const draft = smallDraft();
    draft.places[1].answer = '1';
    draft.places[2].answer = '2';
    draft.places[2].alsoAccept = '';
    const hunt = await publishHunt(draft, FAST);
    expect((await unlockPlace(hunt, 0, '1'))?.name).toBe('First');
    expect(await unlockPlace(hunt, 1, '1')).toBeNull();
    expect((await unlockPlace(hunt, 1, ' 2 '))?.name).toBe('Gift');
  });

  it('rejects wrong, empty and out-of-range passwords', async () => {
    const hunt = await publishHunt(smallDraft(), FAST);
    expect(await unlockPlace(hunt, 0, 'espresso')).toBeNull();
    expect(await unlockPlace(hunt, 0, '')).toBeNull();
    expect(await unlockPlace(hunt, 1, 'latte')).toBeNull();
    expect(await unlockPlace(hunt, 5, 'latte')).toBeNull();
  });

  it('rejects a tampered payload', async () => {
    const hunt = await publishHunt(smallDraft(), FAST);
    const ct = hunt.places[0].payload.ct;
    hunt.places[0].payload.ct = (ct[0] === 'A' ? 'B' : 'A') + ct.slice(1);
    expect(await unlockPlace(hunt, 0, 'latte')).toBeNull();
  });

  it('keeps everything after riddle 1 out of the published file', async () => {
    const draft = demoDraft();
    const json = JSON.stringify(await publishHunt(draft, FAST));
    const [start, first, ...rest] = draft.places;
    // The start and riddle 1 are on her screen from the beginning.
    expect(json).toContain(start.name);
    expect(json).toContain(first.riddle);
    for (const place of [first, ...rest]) {
      expect(json).not.toContain(place.name);
      expect(json).not.toContain(place.note);
      expect(json).not.toContain(String(place.lat));
      expect(json.toLowerCase()).not.toContain(`"${place.answer}"`);
    }
    for (const place of rest) expect(json).not.toContain(place.riddle);
    expect(json).not.toContain(draft.finale);
  });

  it('plays the whole demo hunt', async () => {
    const draft = demoDraft();
    const hunt = await publishHunt(draft, FAST);
    const stops = draft.places.slice(1);
    expect(hunt.startRiddle).toBe(stops[0].riddle);
    for (const [index, place] of stops.entries()) {
      const unlocked = await unlockPlace(hunt, index, place.answer);
      expect(unlocked?.name).toBe(place.name);
      expect(unlocked?.nextRiddle).toBe(stops[index + 1]?.riddle ?? '');
      expect(unlocked?.nextHint).toBe(stops[index + 1]?.hint ?? '');
    }
  });

  it('refuses to publish an incomplete draft', async () => {
    await expect(publishHunt({ ...smallDraft(), places: [] }, FAST)).rejects.toThrow('Add the start');
  });

  it('gives every publish a new id and new ciphertext', async () => {
    const a = await publishHunt(smallDraft(), FAST);
    const b = await publishHunt(smallDraft(), FAST);
    expect(a.id).not.toBe(b.id);
    expect(a.places[0].payload.ct).not.toBe(b.places[0].payload.ct);
  });
});

describe('isPublishedHunt', () => {
  it('accepts a published hunt', async () => {
    expect(isPublishedHunt(await publishHunt(smallDraft(), FAST))).toBe(true);
  });

  it('rejects other data, including the old format without a start', async () => {
    expect(isPublishedHunt(null)).toBe(false);
    expect(isPublishedHunt({})).toBe(false);
    expect(isPublishedHunt(smallDraft())).toBe(false);
    const { start: _start, ...noStart } = await publishHunt(smallDraft(), FAST);
    expect(isPublishedHunt({ ...noStart, v: 1 })).toBe(false);
  });
});
