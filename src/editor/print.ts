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
    el('p', { class: 'pcard__label', text: 'Hádanka 1' }),
    el('p', { class: 'pcard__riddle', text: draft.places[0]?.riddle ?? '' }),
  ]);
}

function riddleCard(draft: Draft, index: number): HTMLElement {
  const foundAt = draft.places[index - 1];
  return el('article', { class: 'pcard' }, [
    el('p', { class: 'pcard__label', text: `Hádanka ${index + 1}` }),
    el('p', { class: 'pcard__riddle pcard__riddle--big', text: draft.places[index].riddle }),
    el('p', { class: 'pcard__small', text: 'Vyřeš ji a odpověď napiš do telefonu.' }),
    el('p', {
      class: 'pcard__footer',
      text: foundAt.name ? `Čekala na tebe na místě ${index}: ${foundAt.name}` : `Čekala na tebe na místě ${index}`,
    }),
  ]);
}

/** Problems that make a print useless, in plain words. */
export function printProblems(draft: Draft, which: 'start' | 'riddles'): string[] {
  if (draft.places.length === 0) return ['Add at least one place first.'];
  if (which === 'start') {
    return draft.places[0].riddle.trim() === '' ? ['Place 1 needs its riddle before you print the start card.'] : [];
  }
  if (draft.places.length < 2) return ['Riddle cards are for places 2 onwards. Add a second place first.'];
  return draft.places
    .map((place, i) => ({ place, i }))
    .filter(({ place, i }) => i > 0 && place.riddle.trim() === '')
    .map(({ i }) => `Place ${i + 1} needs its riddle before you print the riddle cards.`);
}

export function printCards(root: HTMLElement, draft: Draft, which: 'start' | 'riddles', url: string): void {
  const cards =
    which === 'start'
      ? [startCard(draft, url)]
      : draft.places.slice(1).map((_, i) => riddleCard(draft, i + 1));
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
