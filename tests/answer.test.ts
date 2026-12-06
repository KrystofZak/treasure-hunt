import { describe, expect, it } from 'vitest';
import { acceptedAnswers, normalizeAnswer, splitAlternatives } from '../src/lib/answer.ts';

describe('normalizeAnswer', () => {
  it('ignores case, spaces and punctuation', () => {
    expect(normalizeAnswer('  Ice Cream! ')).toBe('icecream');
    expect(normalizeAnswer("O'Brien's")).toBe('obriens');
  });

  it('ignores Czech accents', () => {
    expect(normalizeAnswer('Kryštof')).toBe('krystof');
    expect(normalizeAnswer('Žluťoučký kůň')).toBe('zlutouckykun');
    expect(normalizeAnswer('ŘEKA')).toBe(normalizeAnswer('řeka'));
  });

  it('keeps digits', () => {
    expect(normalizeAnswer('Chapter 12')).toBe('chapter12');
  });

  it('returns an empty string for blank input', () => {
    expect(normalizeAnswer('  !? ')).toBe('');
  });
});

describe('splitAlternatives', () => {
  it('splits on commas, semicolons and new lines', () => {
    expect(splitAlternatives('roses, red rose;rosa\nkvětina')).toEqual(['roses', 'red rose', 'rosa', 'květina']);
  });

  it('drops empty parts', () => {
    expect(splitAlternatives(' , ;')).toEqual([]);
  });
});

describe('acceptedAnswers', () => {
  it('normalizes and removes duplicates', () => {
    expect(acceptedAnswers('Ice cream', 'icecream, gelato')).toEqual(['icecream', 'gelato']);
  });

  it('is empty when nothing usable is given', () => {
    expect(acceptedAnswers('  ', '')).toEqual([]);
  });
});
