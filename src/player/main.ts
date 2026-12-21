import '../styles/tokens.css';
import '../styles/player.css';
import type { Marker } from 'maplibre-gl';
import { byId, el, show } from '../lib/dom.ts';
import { type PlacePayload, type PublishedHunt, isPublishedHunt, unlockPlace } from '../lib/hunt.ts';
import { PREVIEW_KEY } from '../lib/keys.ts';
import type { HuntMap, LngLat } from '../lib/map.ts';
import { MARK_SVG } from '../lib/mark.ts';
import { type Progress, clearProgress, loadProgress, newProgress, saveProgress } from '../lib/progress.ts';

const isPreview = new URLSearchParams(location.search).has('preview');

const ui = {
  previewBanner: byId('preview-banner'),
  loading: byId('screen-loading'),
  error: byId('screen-error'),
  errorText: byId('error-text'),
  retry: byId<HTMLButtonElement>('retry'),
  start: byId('screen-start'),
  startTitle: byId('start-title'),
  startIntro: byId('start-intro'),
  place: byId('screen-place'),
  placeProgress: byId('place-progress'),
  dots: byId('dots'),
  placeCard: byId('place-card'),
  placeName: byId('place-name'),
  placeNote: byId('place-note'),
  done: byId('screen-done'),
  doneTitle: byId('done-title'),
  finale: byId('finale'),
  mapSection: byId('map-section'),
  mapContainer: byId('map'),
  locate: byId<HTMLButtonElement>('locate'),
  locateLabel: byId('locate-label'),
  locateMessage: byId('locate-message'),
  form: byId<HTMLFormElement>('answer-form'),
  riddleLabel: byId('riddle-label'),
  riddle: byId('riddle'),
  answer: byId<HTMLInputElement>('answer'),
  answerMessage: byId('answer-message'),
  unlock: byId<HTMLButtonElement>('unlock'),
  hintToggle: byId<HTMLButtonElement>('hint-toggle'),
  hint: byId('hint'),
  footer: byId('footer'),
  startOver: byId<HTMLButtonElement>('start-over'),
};

byId('done-seal').innerHTML = MARK_SVG;

let hunt: PublishedHunt;
let progress: Progress;
let checking = false;
let hintOpen = false;
let huntMap: HuntMap | null = null;
let markers: Marker[] = [];
let youMarker: Marker | null = null;
let watchId: number | null = null;
let resetArmedUntil = 0;

async function fetchHunt(): Promise<PublishedHunt> {
  let data: unknown;
  if (isPreview) {
    const raw = localStorage.getItem(PREVIEW_KEY);
    if (!raw) throw new Error('No preview found. Open the preview from the editor again.');
    data = JSON.parse(raw);
  } else {
    const response = await fetch('./hunt.json', { cache: 'no-cache' });
    if (!response.ok) throw new Error(`hunt.json answered ${response.status}`);
    data = await response.json();
  }
  if (!isPublishedHunt(data)) throw new Error('The hunt file is damaged.');
  return data;
}

async function boot(): Promise<void> {
  show(ui.previewBanner, isPreview);
  show(ui.error, false);
  show(ui.loading, true);
  try {
    hunt = await fetchHunt();
  } catch (error) {
    console.error('Could not load the hunt', error);
    ui.errorText.textContent =
      isPreview && error instanceof Error && error.message.startsWith('No preview')
        ? error.message
        : 'Zkontroluj připojení k internetu a zkus to znovu.';
    show(ui.loading, false);
    show(ui.error, true);
    return;
  }
  document.title = hunt.title || document.title;
  progress = loadProgress(hunt.id);
  show(ui.loading, false);
  render();
}

/** The last place she reached, or the X before she has found any. */
function currentSpot(): LngLat {
  const place = progress.unlocked[progress.unlocked.length - 1];
  return place ? [place.lng, place.lat] : [hunt.mark.lng, hunt.mark.lat];
}

function render(): void {
  const total = hunt.count;
  const found = progress.unlocked.length;
  const place = progress.unlocked[found - 1];
  const screen = progress.finished ? 'done' : found === 0 ? 'start' : 'place';

  show(ui.start, screen === 'start');
  show(ui.place, screen === 'place');
  show(ui.done, screen === 'done');

  ui.startTitle.textContent = hunt.title;
  ui.startIntro.textContent = hunt.intro;

  if (place) {
    ui.placeProgress.textContent = `Místo ${found} z ${total}`;
    ui.dots.replaceChildren(
      ...Array.from({ length: total }, (_, i) =>
        el('span', { class: `dot${i < found - 1 ? ' dot--done' : ''}${i === found - 1 ? ' dot--current' : ''}` }),
      ),
    );
    ui.placeName.textContent = place.name;
    ui.placeNote.textContent = place.note;
    show(ui.placeNote, place.note !== '');
  }

  ui.finale.textContent = progress.unlocked[total - 1]?.finale || 'Tvůj dárek je přímo tady.';

  const asking = !progress.finished && found < total;
  show(ui.form, asking);
  if (asking) {
    ui.riddleLabel.textContent = `Hádanka ${found + 1}`;
    setRiddle(found === 0 ? hunt.startRiddle : (place?.nextRiddle ?? ''));
    const last = found === total - 1;
    ui.unlock.textContent = checking ? 'Ověřuji…' : last ? 'Odemknout poklad' : 'Odemknout další hádanku';
    ui.unlock.disabled = checking;
    const hintText = found === 0 ? hunt.startHint : (place?.nextHint ?? '');
    ui.hint.textContent = hintText;
    show(ui.hint, hintOpen && hintText !== '');
    show(ui.hintToggle, !hintOpen && hintText !== '');
  }
  show(ui.footer, found > 0);

  ui.mapSection.classList.toggle('map-section--tall', progress.finished);
  show(ui.mapSection, true);
  renderMap();
}

function setRiddle(text: string): void {
  ui.riddle.replaceChildren(...text.split('\n').map((line) => el('span', { class: 'riddle__line', text: line })));
  fitRiddle();
  // The display font may still be loading, and it is wider than the fallback.
  void document.fonts.ready.then(fitRiddle);
}

/** Shrinks the riddle until its longest verse fits on one line, so every riddle reads as four lines. */
function fitRiddle(): void {
  const box = ui.riddle;
  box.style.fontSize = '';
  const room = box.clientWidth;
  if (room === 0) return;
  const widest = Math.max(...Array.from(box.children, (line) => line.scrollWidth));
  if (widest <= room) return;
  const size = parseFloat(getComputedStyle(box).fontSize);
  box.style.fontSize = `${Math.floor(((size * room) / widest) * 100) / 100}px`;
}

let riddleWidth = 0;
new ResizeObserver(() => {
  // Refit only when the width changes; the refit itself changes the height.
  if (ui.riddle.clientWidth === riddleWidth) return;
  riddleWidth = ui.riddle.clientWidth;
  fitRiddle();
}).observe(ui.riddle);

// The map library is large, so it loads after the first screen is on show.
type MapLib = typeof import('../lib/map.ts');
let mapLib: Promise<MapLib> | null = null;
const loadMapLib = (): Promise<MapLib> => (mapLib ??= import('../lib/map.ts'));

function renderMap(): void {
  loadMapLib()
    .then(drawMap)
    .catch((error: unknown) => {
      console.error('Map failed to load', error);
      ui.locateMessage.textContent = 'Mapa se nenačetla. Hádanky fungují i bez ní.';
    });
}

/** Room kept around the pins when framing; a fixed 56px would leave a zoomed-in phone almost no map. */
function mapPadding(): number {
  return Math.max(24, Math.min(56, Math.round(ui.mapContainer.clientWidth * 0.15)));
}

/** Her map shows the big X and the places she has reached, never the one she is looking for. */
function drawMap({ addPin, createMap, focusOn, frame, pinElement, setMark, setRoute }: MapLib): void {
  const mark: LngLat = [hunt.mark.lng, hunt.mark.lat];
  const points: LngLat[] = progress.unlocked.map((p): LngLat => [p.lng, p.lat]);
  huntMap ??= createMap(ui.mapContainer, points[points.length - 1] ?? mark, 15);
  const { map, ready } = huntMap;
  map.resize();

  for (const marker of markers) marker.remove();
  markers = progress.unlocked.map((place, i) => {
    const isLastPlace = i === hunt.count - 1;
    const isCurrent = i === progress.unlocked.length - 1 && !progress.finished;
    const element = pinElement(String(i + 1), isLastPlace ? 'gift' : 'default', isCurrent ? 'large' : 'small');
    if (isCurrent && !isLastPlace) element.classList.add('pin--selected');
    element.setAttribute('role', 'img');
    element.setAttribute('aria-label', `Místo ${i + 1}: ${place.name}`);
    return addPin(map, [place.lng, place.lat], element);
  });

  void ready.then(() => {
    setMark(map, mark);
    setRoute(map, points);
    // Close enough to read the streets around the X.
    if (points.length === 0) focusOn(map, mark, mapPadding(), 16);
    else frame(map, progress.finished ? points : points.slice(-2), mapPadding());
  });
}

async function onSubmit(event: SubmitEvent): Promise<void> {
  event.preventDefault();
  if (checking) return;
  const value = ui.answer.value;
  if (value.trim() === '') {
    showAnswerError('Nejdřív napiš heslo.');
    return;
  }
  checking = true;
  render();
  let unlocked: PlacePayload | null = null;
  try {
    unlocked = await unlockPlace(hunt, progress.unlocked.length, value);
  } catch (error) {
    console.error('Unlock failed', error);
  }
  checking = false;
  if (!unlocked) {
    render();
    showAnswerError('Tohle heslo nesedí. Jsi na místě, kam vede hádanka?');
    return;
  }
  const unlockedAll = progress.unlocked.length + 1 === hunt.count;
  progress = { ...progress, unlocked: [...progress.unlocked, unlocked], finished: unlockedAll };
  saveProgress(progress);
  hintOpen = false;
  ui.answer.value = '';
  clearAnswerError();
  if (unlockedAll) stopLocating();
  render();
  celebrate(unlockedAll ? ui.done : ui.placeCard);
  window.scrollTo({ top: 0, behavior: 'smooth' });
  (unlockedAll ? ui.doneTitle : ui.placeName).focus({ preventScroll: true });
}

function showAnswerError(message: string): void {
  ui.answerMessage.textContent = message;
  ui.answerMessage.classList.add('answer__message--error');
  ui.answer.setAttribute('aria-invalid', 'true');
  ui.form.classList.remove('nudge');
  void ui.form.offsetWidth; // restart the animation
  ui.form.classList.add('nudge');
}

function clearAnswerError(): void {
  ui.answerMessage.textContent = '';
  ui.answerMessage.classList.remove('answer__message--error');
  ui.answer.removeAttribute('aria-invalid');
}

function celebrate(node: HTMLElement): void {
  node.classList.remove('is-entering');
  void node.offsetWidth;
  node.classList.add('is-entering');
}

function onStartOver(): void {
  if (Date.now() > resetArmedUntil) {
    resetArmedUntil = Date.now() + 4000;
    ui.startOver.textContent = 'Klepni ještě jednou a začneš od začátku';
    setTimeout(() => {
      if (Date.now() >= resetArmedUntil) ui.startOver.textContent = 'Začít znovu';
    }, 4100);
    return;
  }
  resetArmedUntil = 0;
  ui.startOver.textContent = 'Začít znovu';
  clearProgress(hunt.id);
  progress = newProgress(hunt.id);
  hintOpen = false;
  stopLocating();
  clearAnswerError();
  render();
  window.scrollTo({ top: 0 });
}

function stopLocating(): void {
  if (watchId !== null) navigator.geolocation.clearWatch(watchId);
  watchId = null;
  youMarker?.remove();
  youMarker = null;
  ui.locate.setAttribute('aria-pressed', 'false');
  ui.locateLabel.textContent = 'Kde jsem';
}

function onLocate(): void {
  void loadMapLib().then((lib) => startLocating(lib));
}

function startLocating({ addPin, frame }: MapLib): void {
  if (watchId !== null) {
    stopLocating();
    ui.locateMessage.textContent = '';
    return;
  }
  if (!('geolocation' in navigator) || !huntMap) {
    ui.locateMessage.textContent = 'Tenhle telefon neumí sdílet polohu.';
    return;
  }
  const { map } = huntMap;
  ui.locate.setAttribute('aria-pressed', 'true');
  ui.locateLabel.textContent = 'Hledám tě…';
  let framed = false;
  watchId = navigator.geolocation.watchPosition(
    (position) => {
      const at: LngLat = [position.coords.longitude, position.coords.latitude];
      if (!youMarker) {
        const dot = el('div', { class: 'you-dot', attrs: { role: 'img', 'aria-label': 'Tady jsi' } });
        youMarker = addPin(map, at, dot);
      } else {
        youMarker.setLngLat(at);
      }
      ui.locateLabel.textContent = 'Skrýt polohu';
      ui.locateMessage.textContent = '';
      if (!framed) {
        framed = true;
        frame(map, [at, currentSpot()], mapPadding());
      }
    },
    (error) => {
      console.warn('Location error', error);
      stopLocating();
      ui.locateMessage.textContent =
        error.code === error.PERMISSION_DENIED
          ? 'Poloha je pro tuhle stránku vypnutá. Zapni ji v nastavení prohlížeče.'
          : 'Polohu se nepodařilo zjistit. Zkus to venku.';
    },
    { enableHighAccuracy: true, maximumAge: 10_000, timeout: 20_000 },
  );
}

ui.form.addEventListener('submit', (event) => void onSubmit(event));
ui.answer.addEventListener('input', clearAnswerError);
ui.hintToggle.addEventListener('click', () => {
  hintOpen = true;
  render();
});
ui.startOver.addEventListener('click', onStartOver);
ui.locate.addEventListener('click', onLocate);
ui.retry.addEventListener('click', () => void boot());

void boot();
