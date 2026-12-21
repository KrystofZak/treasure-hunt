import { renderSVG } from 'uqr';
import { el } from '../lib/dom.ts';
import type { Draft } from '../lib/hunt.ts';
import { MARK_SVG } from '../lib/mark.ts';

export function qrSvg(url: string): string {
  // Ink on light papyrus keeps well over the contrast scanners need.
  return renderSVG(url, { ecc: 'M', border: 2, blackColor: '#2E1F12', whiteColor: '#F3E6C8' });
}

function startCard(draft: Draft, url: string): HTMLElement {
  const seal = el('div', { class: 'pcard__seal' });
  seal.innerHTML = MARK_SVG;
  const qr = el('div', { class: 'pcard__qr' });
  qr.innerHTML = qrSvg(url);
  return el('article', { class: 'pcard pcard--start' }, [
    seal,
    el('h1', { class: 'pcard__title', text: draft.title }),
    qr,
    el('p', { class: 'pcard__small', text: 'Naskenuj kód telefonem a začni' }),
  ]);
}

/** The card you leave at a place: the word she types to unlock the next riddle. */
function passwordCard(draft: Draft, index: number): HTMLElement {
  const place = draft.places[index];
  return el('article', { class: 'pcard' }, [
    el('p', { class: 'pcard__label', text: `Místo ${index}` }),
    el('p', { class: 'pcard__password', text: place.answer }),
    el('p', { class: 'pcard__small', text: 'Napiš to do telefonu.' }),
    el('p', { class: 'pcard__footer', text: place.name }),
  ]);
}

/** Problems that make a print useless, in plain words. */
export function printProblems(draft: Draft, which: 'start' | 'passwords'): string[] {
  if (draft.places.length === 0) return ['Add the start first.'];
  if (which === 'start') return [];
  if (draft.places.length < 2) return ['Password cards are for the places after the start. Add a place first.'];
  return draft.places
    .map((place, i) => ({ place, i }))
    .filter(({ place, i }) => i > 0 && place.answer.trim() === '')
    .map(({ i }) => `Place ${i} needs its password before you print the password cards.`);
}

export function printCards(root: HTMLElement, draft: Draft, which: 'start' | 'passwords', url: string): void {
  const cards =
    which === 'start'
      ? [startCard(draft, url)]
      : draft.places.slice(1).map((_, i) => passwordCard(draft, i + 1));
  const pages: HTMLElement[] = [];
  for (let i = 0; i < cards.length; i += 4) {
    pages.push(el('section', { class: 'ppage' }, cards.slice(i, i + 4)));
  }
  root.replaceChildren(...pages);
  const cleanup = () => {
    root.replaceChildren();
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  // Give the fonts a moment so the first print preview isn't in a fallback face.
  void document.fonts.ready.then(() => window.print());
}
