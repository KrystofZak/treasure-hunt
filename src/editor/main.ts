import '../styles/tokens.css';
import '../styles/editor.css';
import type { MapMouseEvent, Marker } from 'maplibre-gl';
import { byId, el, show } from '../lib/dom.ts';
import { type Draft, type DraftPlace, publishHunt, validateDraft } from '../lib/hunt.ts';
import { PREVIEW_KEY } from '../lib/keys.ts';
import { type LngLat, type Padding, addPin, createMap, focusOn, frame, pinElement, setRoute } from '../lib/map.ts';
import { MARK_SVG, START_SVG } from '../lib/mark.ts';
import { demoDraft } from './demo.ts';
import { isDraft, loadDraft, newPlaceId, routeLengthKm, saveDraft } from './draft.ts';
import { printCards, printProblems, qrSvg } from './print.ts';

/** Where her app is deployed. Change it here or in the editor if the repo moves. */
const DEFAULT_HUNT_URL = 'https://krystofzak.github.io/treasure-hunt/';
const URL_KEY = 'treasure-hunt:url';

const ui = {
  summary: byId('summary'),
  preview: byId<HTMLButtonElement>('preview'),
  publish: byId<HTMLButtonElement>('publish'),
  addPlace: byId<HTMLButtonElement>('add-place'),
  addPlaceLabel: byId('add-place-label'),
  routeEmpty: byId('route-empty'),
  loadExample: byId<HTMLButtonElement>('load-example'),
  route: byId<HTMLOListElement>('route'),
  huntTitle: byId<HTMLInputElement>('hunt-title'),
  huntIntro: byId<HTMLTextAreaElement>('hunt-intro'),
  qr: byId('qr'),
  huntUrl: byId<HTMLInputElement>('hunt-url'),
  printStart: byId<HTMLButtonElement>('print-start'),
  printPasswords: byId<HTMLButtonElement>('print-passwords'),
  problems: byId('problems'),
  backup: byId<HTMLButtonElement>('backup'),
  restore: byId<HTMLInputElement>('restore'),
  search: byId<HTMLFormElement>('search'),
  searchInput: byId<HTMLInputElement>('search-input'),
  searchButton: byId<HTMLButtonElement>('search-button'),
  searchResults: byId<HTMLUListElement>('search-results'),
  map: byId('map'),
  addTip: byId('add-tip'),
  card: byId('place-card'),
  cardHeading: byId('place-heading'),
  deletePlace: byId<HTMLButtonElement>('delete-place'),
  deleteConfirm: byId('delete-confirm'),
  closeCard: byId<HTMLButtonElement>('close-card'),
  riddleWhere: byId('riddle-where'),
  startHelp: byId('start-help'),
  finaleWrap: byId('finale-wrap'),
  noteWrap: byId('note-wrap'),
  /** Fields a place has but the start doesn't: it needs no riddle or password. */
  placeOnly: ['riddle-wrap', 'answer-wrap', 'also-wrap', 'hint-wrap'].map((id) => byId(id)),
  toast: byId('toast'),
  printRoot: byId('print-root'),
};

const fields = {
  riddle: byId<HTMLTextAreaElement>('f-riddle'),
  answer: byId<HTMLInputElement>('f-answer'),
  alsoAccept: byId<HTMLInputElement>('f-also'),
  hint: byId<HTMLInputElement>('f-hint'),
  name: byId<HTMLInputElement>('f-name'),
  note: byId<HTMLInputElement>('f-note'),
} satisfies Record<string, HTMLInputElement | HTMLTextAreaElement>;
const finaleField = byId<HTMLTextAreaElement>('f-finale');

byId('topbar-seal').innerHTML = MARK_SVG;

let draft: Draft = loadDraft();
let selectedId: string | null = draft.places[0]?.id ?? null;
let addMode = false;
let deleteArmedUntil = 0;
let saved = true;
let toastTimer = 0;
const markers = new Map<string, Marker>();

const points = (): LngLat[] => draft.places.map((p) => [p.lng, p.lat]);
/** The first stop is the start; the places after it are numbered from 1, as on her phone. */
const stopLabel = (index: number): string => (index === 0 ? 'Start' : `Place ${index}`);
const selectedIndex = (): number => draft.places.findIndex((p) => p.id === selectedId);

const huntMap = createMap(ui.map, draft.places.length > 0 ? points()[0] : [15, 50], draft.places.length > 0 ? 14 : 3.5);
void huntMap.ready.then(() => {
  setRoute(huntMap.map, points());
  frame(huntMap.map, points(), viewPadding(), false);
});

const wide = window.matchMedia('(min-width: 60rem)');

/** Keeps pins clear of the search bar and, on wide screens, the floating place card. */
function viewPadding(): Padding {
  const cardOver = wide.matches && !ui.card.hidden;
  return { top: 96, bottom: 56, left: 56, right: cardOver ? ui.card.offsetWidth + 56 : 56 };
}

function huntUrl(): string {
  const stored = localStorage.getItem(URL_KEY);
  if (stored) return stored;
  if (location.hostname.endsWith('github.io')) return new URL('./', location.href).href;
  return DEFAULT_HUNT_URL;
}

function persist(): void {
  saved = saveDraft(draft);
  renderSummary();
}

function toast(message: string): void {
  ui.toast.textContent = message;
  show(ui.toast, true);
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => show(ui.toast, false), 7000);
}

function renderSummary(): void {
  const places = draft.places.length - 1;
  const km = routeLengthKm(draft.places).toFixed(1);
  const counts =
    places < 0
      ? 'No places yet'
      : places === 0
        ? 'Only the start so far'
        : `Start and ${places} ${places === 1 ? 'place' : 'places'}, about ${km} km on foot`;
  ui.summary.textContent = saved
    ? `${counts}. Saved in this browser.`
    : `${counts}. This browser didn't save the draft. Download a backup to keep it.`;
}

/** The place number in the route list; the start shows its flag and the gift the seal, as on the map. */
function routeNumber(index: number, isGift: boolean): HTMLElement {
  if (index > 0 && !isGift) return el('span', { class: 'route__num', text: String(index) });
  const badge = el('span', { class: 'route__num route__num--mark' });
  badge.innerHTML = `${index === 0 ? START_SVG : MARK_SVG}<span class="visually-hidden">${stopLabel(index)}</span>`;
  return badge;
}

function renderRoute(): void {
  const n = draft.places.length;
  show(ui.routeEmpty, n === 0);
  ui.route.replaceChildren(
    ...draft.places.map((place, i) => {
      const isSelected = place.id === selectedId;
      const isLast = i === n - 1;
      const sub =
        i === 0
          ? 'She sees it from the beginning'
          : [isLast ? 'The gift' : '', place.answer ? `Password: ${place.answer}` : 'No password yet']
              .filter(Boolean)
              .join('. ');
      const select = el(
        'button',
        {
          class: 'route__select',
          attrs: { type: 'button', ...(isSelected ? { 'aria-current': 'true' } : {}) },
          on: { click: () => selectPlace(place.id) },
        },
        [
          routeNumber(i, isLast && n > 1),
          el('span', { class: 'route__text' }, [
            el('span', { class: 'route__name', text: place.name || 'Unnamed place' }),
            el('span', { class: 'route__sub', text: sub }),
          ]),
        ],
      );
      const up = el('button', {
        class: 'icon-button route__move',
        attrs: { type: 'button', 'aria-label': `Move ${stopLabel(i).toLowerCase()} earlier` },
        on: { click: () => move(i, -1, 'up') },
      });
      up.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 15 6-6 6 6"/></svg>';
      up.disabled = i === 0;
      up.dataset.dir = 'up';
      const down = el('button', {
        class: 'icon-button route__move',
        attrs: { type: 'button', 'aria-label': `Move ${stopLabel(i).toLowerCase()} later` },
        on: { click: () => move(i, 1, 'down') },
      });
      down.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
      down.disabled = isLast;
      down.dataset.dir = 'down';
      return el('li', { class: `route__item${isSelected ? ' is-selected' : ''}`, attrs: { 'data-id': place.id } }, [
        select,
        up,
        down,
      ]);
    }),
  );
}

function renderMarkers(): void {
  const { map } = huntMap;
  for (const marker of markers.values()) marker.remove();
  markers.clear();
  const n = draft.places.length;
  draft.places.forEach((place, i) => {
    const isGift = i === n - 1 && n > 1;
    const element = pinElement(String(i), i === 0 ? 'start' : isGift ? 'gift' : 'default');
    if (place.id === selectedId) element.classList.add('pin--selected');
    element.setAttribute('role', 'button');
    element.setAttribute('aria-label', `${stopLabel(i)}: ${place.name || 'unnamed'}`);
    element.addEventListener('click', (event) => {
      event.stopPropagation();
      if (!addMode) selectPlace(place.id);
    });
    const marker = addPin(map, [place.lng, place.lat], element, { draggable: true });
    marker.on('dragend', () => {
      const at = marker.getLngLat();
      place.lat = Math.round(at.lat * 1e6) / 1e6;
      place.lng = Math.round(at.lng * 1e6) / 1e6;
      persist();
      setRoute(map, points());
    });
    markers.set(place.id, marker);
  });
  if (map.loaded()) setRoute(map, points());
}

function renderCard(): void {
  const index = selectedIndex();
  const place = draft.places[index];
  show(ui.card, Boolean(place) && !addMode);
  if (!place) return;
  const n = draft.places.length;
  const isLast = index === n - 1;
  const isStart = index === 0;
  ui.cardHeading.textContent = isLast && !isStart ? `${stopLabel(index)}, the gift` : stopLabel(index);
  show(ui.startHelp, isStart);
  for (const wrap of ui.placeOnly) show(wrap, !isStart);
  show(ui.noteWrap, !isLast || isStart);
  for (const [key, input] of Object.entries(fields) as [keyof typeof fields, HTMLInputElement][]) {
    if (input.value !== place[key]) input.value = place[key];
  }
  const previous = draft.places[index - 1];
  ui.riddleWhere.textContent =
    index <= 1
      ? `Riddle ${index}. She reads it on her phone at the start.`
      : `Riddle ${index}. She reads it on her phone once she types the password at place ${index - 1}${previous?.name ? `, ${previous.name}` : ''}.`;
  show(ui.finaleWrap, isLast && !isStart);
  if (finaleField.value !== draft.finale) finaleField.value = draft.finale;
  show(ui.deleteConfirm, false);
  deleteArmedUntil = 0;
}

function renderProblems(): void {
  const problems = draft.places.length > 0 ? validateDraft(draft) : [];
  show(ui.problems, problems.length > 0);
  ui.problems.replaceChildren(
    el('h2', { text: 'Before you publish' }),
    el(
      'ul',
      {},
      problems.map((problem) => el('li', { text: problem })),
    ),
  );
}

function renderQr(): void {
  ui.qr.innerHTML = qrSvg(huntUrl());
}

function renderAddMode(): void {
  ui.addPlace.setAttribute('aria-pressed', String(addMode));
  ui.addPlaceLabel.textContent = addMode ? 'Cancel' : 'Add a place';
  const next = draft.places.length === 0 ? 'she starts' : `place ${draft.places.length} is`;
  ui.addTip.textContent = `Tap the map where ${next}. Press Esc to cancel.`;
  show(ui.addTip, addMode);
  huntMap.map.getCanvas().style.cursor = addMode ? 'crosshair' : '';
}

function renderAll(): void {
  renderSummary();
  renderRoute();
  renderMarkers();
  renderCard();
  renderProblems();
  renderAddMode();
}

function selectPlace(id: string | null): void {
  selectedId = id;
  addMode = false;
  renderRoute();
  renderMarkers();
  renderCard();
  renderAddMode();
  const place = draft.places.find((p) => p.id === id);
  if (place) focusOn(huntMap.map, [place.lng, place.lat], viewPadding());
}

function move(index: number, delta: number, dir: 'up' | 'down'): void {
  const target = index + delta;
  if (target < 0 || target >= draft.places.length) return;
  const places = [...draft.places];
  [places[index], places[target]] = [places[target], places[index]];
  draft = { ...draft, places };
  persist();
  renderAll();
  const button = ui.route.querySelector<HTMLButtonElement>(`[data-id="${places[target].id}"] [data-dir="${dir}"]`);
  (button && !button.disabled ? button : ui.route.querySelector<HTMLButtonElement>(`[data-id="${places[target].id}"] .route__select`))?.focus();
}

function addPlaceAt(lng: number, lat: number, name = ''): void {
  const place: DraftPlace = {
    id: newPlaceId(),
    lat: Math.round(lat * 1e6) / 1e6,
    lng: Math.round(lng * 1e6) / 1e6,
    name,
    note: '',
    riddle: '',
    answer: '',
    alsoAccept: '',
    hint: '',
  };
  draft = { ...draft, places: [...draft.places, place] };
  selectedId = place.id;
  addMode = false;
  persist();
  renderAll();
  (draft.places.length === 1 ? fields.name : fields.riddle).focus();
}

function setDraft(next: Draft): void {
  draft = next;
  selectedId = draft.places[0]?.id ?? null;
  addMode = false;
  persist();
  ui.huntTitle.value = draft.title;
  ui.huntIntro.value = draft.intro;
  renderAll();
  frame(huntMap.map, points(), viewPadding());
}

function download(filename: string, contents: string): void {
  const url = URL.createObjectURL(new Blob([contents], { type: 'application/json' }));
  const link = el('a', { attrs: { href: url, download: filename } });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function withBusy(button: HTMLButtonElement, label: string, task: () => Promise<void>): Promise<void> {
  const original = button.innerHTML;
  button.disabled = true;
  button.textContent = label;
  try {
    await task();
  } finally {
    button.disabled = false;
    button.innerHTML = original;
  }
}

function blockedByProblems(): boolean {
  const problems = validateDraft(draft);
  if (problems.length === 0) return false;
  renderProblems();
  show(ui.problems, true);
  toast(problems[0]);
  ui.problems.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  return true;
}

async function onPublish(): Promise<void> {
  if (blockedByProblems()) return;
  await withBusy(ui.publish, 'Encrypting…', async () => {
    const hunt = await publishHunt(draft);
    download('hunt.json', `${JSON.stringify(hunt, null, 2)}\n`);
    toast('Downloaded hunt.json. Replace public/hunt.json in the repo with it and push to publish.');
  });
}

async function onPreview(): Promise<void> {
  if (blockedByProblems()) return;
  // Open the tab right away so the browser doesn't treat it as an unrequested pop-up.
  const tab = window.open('', '_blank');
  await withBusy(ui.preview, 'Preparing…', async () => {
    const hunt = await publishHunt(draft);
    localStorage.setItem(PREVIEW_KEY, JSON.stringify(hunt));
    const url = new URL('./index.html?preview=1', location.href).href;
    if (tab) tab.location.href = url;
    else toast('Your browser blocked the new tab. Allow pop-ups for this page, then try again.');
  });
}

function onPrint(which: 'start' | 'passwords'): void {
  const problems = printProblems(draft, which);
  if (problems.length > 0) {
    toast(problems[0]);
    return;
  }
  printCards(ui.printRoot, draft, which, huntUrl());
}

function onDelete(): void {
  const index = selectedIndex();
  if (index < 0) return;
  if (Date.now() > deleteArmedUntil) {
    deleteArmedUntil = Date.now() + 4000;
    ui.deleteConfirm.textContent = 'Press delete again to remove this place.';
    show(ui.deleteConfirm, true);
    setTimeout(() => {
      if (Date.now() >= deleteArmedUntil) show(ui.deleteConfirm, false);
    }, 4100);
    return;
  }
  const places = draft.places.filter((_, i) => i !== index);
  draft = { ...draft, places };
  selectedId = places[Math.min(index, places.length - 1)]?.id ?? null;
  persist();
  renderAll();
  toast(`${stopLabel(index)} deleted.`);
}

interface SearchResult {
  display_name: string;
  name?: string;
  lat: string;
  lon: string;
}

async function onSearch(event: SubmitEvent): Promise<void> {
  event.preventDefault();
  const query = ui.searchInput.value.trim();
  if (query === '') return;
  await withBusy(ui.searchButton, 'Searching…', async () => {
    let results: SearchResult[] = [];
    let failed = false;
    try {
      // Nominatim (OpenStreetMap). Searched only on submit, per its usage policy.
      const params = new URLSearchParams({ q: query, format: 'jsonv2', limit: '5' });
      const response = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, {
        headers: { 'Accept-Language': navigator.language },
      });
      if (!response.ok) throw new Error(`Search answered ${response.status}`);
      results = (await response.json()) as SearchResult[];
    } catch (error) {
      console.error('Search failed', error);
      failed = true;
    }
    renderResults(results, failed);
  });
}

function renderResults(results: SearchResult[], failed: boolean): void {
  show(ui.searchResults, true);
  if (failed || results.length === 0) {
    ui.searchResults.replaceChildren(
      el('li', {
        class: 'search__empty',
        text: failed ? "Search isn't working right now. Try again in a minute." : 'Nothing found. Try a street name or a landmark.',
      }),
    );
    return;
  }
  ui.searchResults.replaceChildren(
    ...results.map((result) => {
      const lng = Number(result.lon);
      const lat = Number(result.lat);
      const name = result.name || result.display_name.split(',')[0];
      return el('li', { class: 'search__result' }, [
        el('button', {
          class: 'search__show',
          attrs: { type: 'button' },
          text: result.display_name,
          on: {
            click: () => {
              show(ui.searchResults, false);
              focusOn(huntMap.map, [lng, lat], viewPadding(), 16.5);
            },
          },
        }),
        el('button', {
          class: 'chip',
          attrs: { type: 'button' },
          text: 'Add as place',
          on: {
            click: () => {
              show(ui.searchResults, false);
              addPlaceAt(lng, lat, name);
              focusOn(huntMap.map, [lng, lat], viewPadding(), 16.5);
            },
          },
        }),
      ]);
    }),
  );
}

async function onRestore(): Promise<void> {
  const file = ui.restore.files?.[0];
  ui.restore.value = '';
  if (!file) return;
  try {
    const parsed: unknown = JSON.parse(await file.text());
    if (!isDraft(parsed)) throw new Error('Not a hunt backup');
    setDraft(parsed);
    toast(`Restored the start and ${Math.max(0, parsed.places.length - 1)} places from ${file.name}.`);
  } catch (error) {
    console.error('Restore failed', error);
    toast("That file isn't a hunt backup. Pick a file made with Download backup.");
  }
}

// Wire up
for (const [key, input] of Object.entries(fields) as [keyof typeof fields, HTMLInputElement][]) {
  input.addEventListener('input', () => {
    const place = draft.places[selectedIndex()];
    if (!place) return;
    place[key] = input.value;
    persist();
    renderRoute();
    renderProblems();
    if (key === 'name') {
      markers.get(place.id)?.getElement().setAttribute('aria-label', `${stopLabel(selectedIndex())}: ${place.name}`);
      renderCard();
    }
  });
}
finaleField.addEventListener('input', () => {
  draft.finale = finaleField.value;
  persist();
});
ui.huntTitle.addEventListener('input', () => {
  draft.title = ui.huntTitle.value;
  persist();
});
ui.huntIntro.addEventListener('input', () => {
  draft.intro = ui.huntIntro.value;
  persist();
});
ui.huntUrl.addEventListener('change', () => {
  const value = ui.huntUrl.value.trim();
  if (value === '' || value === DEFAULT_HUNT_URL) localStorage.removeItem(URL_KEY);
  else localStorage.setItem(URL_KEY, value);
  ui.huntUrl.value = huntUrl();
  renderQr();
});

ui.addPlace.addEventListener('click', () => {
  addMode = !addMode;
  renderAddMode();
  renderCard();
});
huntMap.map.on('click', (event: MapMouseEvent) => {
  if (addMode) addPlaceAt(event.lngLat.lng, event.lngLat.lat);
});
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  if (addMode) {
    addMode = false;
    renderAddMode();
    renderCard();
  }
  show(ui.searchResults, false);
});

ui.closeCard.addEventListener('click', () => selectPlace(null));
ui.deletePlace.addEventListener('click', onDelete);
ui.loadExample.addEventListener('click', () => setDraft(demoDraft()));
ui.publish.addEventListener('click', () => void onPublish());
ui.preview.addEventListener('click', () => void onPreview());
ui.printStart.addEventListener('click', () => onPrint('start'));
ui.printPasswords.addEventListener('click', () => onPrint('passwords'));
ui.search.addEventListener('submit', (event) => void onSearch(event));
ui.backup.addEventListener('click', () => {
  const date = new Date().toISOString().slice(0, 10);
  download(`hunt-backup-${date}.json`, `${JSON.stringify(draft, null, 2)}\n`);
});
ui.restore.addEventListener('change', () => void onRestore());

ui.huntTitle.value = draft.title;
ui.huntIntro.value = draft.intro;
ui.huntUrl.value = huntUrl();
renderQr();
renderAll();
