import '../styles/tokens.css';
import '../styles/player.css';
import type { Marker } from 'maplibre-gl';
import { byId, el, show } from '../lib/dom.ts';
import { type PlacePayload, type PublishedHunt, isPublishedHunt, unlockPlace } from '../lib/hunt.ts';
import { PREVIEW_KEY } from '../lib/keys.ts';
import type { HuntMap, LngLat } from '../lib/map.ts';
import { type Progress, clearProgress, loadProgress, newProgress, saveProgress } from '../lib/progress.ts';
import { SEAL_SVG } from '../lib/seal.ts';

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
  directions: byId<HTMLAnchorElement>('directions'),
  done: byId('screen-done'),
  doneTitle: byId('done-title'),
  finale: byId('finale'),
  mapSection: byId('map-section'),
  mapContainer: byId('map'),
  mapCount: byId('map-count'),
  locate: byId<HTMLButtonElement>('locate'),
  locateLabel: byId('locate-label'),
  locateMessage: byId('locate-message'),
  form: byId<HTMLFormElement>('answer-form'),
  answerLabel: byId('answer-label'),
  answer: byId<HTMLInputElement>('answer'),
  answerMessage: byId('answer-message'),
  unlock: byId<HTMLButtonElement>('unlock'),
  hintToggle: byId<HTMLButtonElement>('hint-toggle'),
  hint: byId('hint'),
  foundGift: byId<HTMLButtonElement>('found-gift'),
  footer: byId('footer'),
  startOver: byId<HTMLButtonElement>('start-over'),
};

for (const id of ['place-seal', 'done-seal']) byId(id).innerHTML = SEAL_SVG;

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
        : 'Check your internet connection, then try again.';
    show(ui.loading, false);
    show(ui.error, true);
    return;
  }
  document.title = hunt.title || document.title;
  progress = loadProgress(hunt.id);
  show(ui.loading, false);
  render();
}

function currentPlace(): PlacePayload | undefined {
  return progress.unlocked[progress.unlocked.length - 1];
}

function directionsUrl(place: PlacePayload): string {
  const params = new URLSearchParams({ api: '1', destination: `${place.lat},${place.lng}`, travelmode: 'walking' });
  return `https://www.google.com/maps/dir/?${params}`;
}

function render(): void {
  const total = hunt.count;
  const found = progress.unlocked.length;
  const place = currentPlace();
  const screen = progress.finished ? 'done' : found === 0 ? 'start' : 'place';

  show(ui.start, screen === 'start');
  show(ui.place, screen === 'place');
  show(ui.done, screen === 'done');

  ui.startTitle.textContent = hunt.title;
  ui.startIntro.textContent = hunt.intro;

  if (place) {
    ui.placeProgress.textContent = `Place ${found} of ${total}`;
    ui.dots.replaceChildren(
      ...Array.from({ length: total }, (_, i) =>
        el('span', { class: `dot${i < found - 1 ? ' dot--done' : ''}${i === found - 1 ? ' dot--current' : ''}` }),
      ),
    );
    ui.placeName.textContent = place.name;
    ui.placeNote.textContent = place.note;
    show(ui.placeNote, place.note !== '');
    ui.directions.href = directionsUrl(place);
  }

  ui.finale.textContent = progress.unlocked[total - 1]?.finale || 'Your gift is right here.';

  const asking = !progress.finished && found < total;
  show(ui.form, asking);
  if (asking) {
    ui.answerLabel.textContent =
      found === 0 ? 'Solve the riddle on your card, then type the answer.' : 'Solved the riddle waiting here? Type the answer.';
    ui.unlock.textContent = checking ? 'Checking…' : found === 0 ? 'Unlock the first place' : 'Unlock the next place';
    ui.unlock.disabled = checking;
    const hintText = found === 0 ? hunt.startHint : (place?.nextHint ?? '');
    ui.hint.textContent = hintText;
    show(ui.hint, hintOpen && hintText !== '');
    show(ui.hintToggle, !hintOpen && hintText !== '');
  }
  show(ui.foundGift, !progress.finished && found === total);
  show(ui.footer, found > 0);

  show(ui.mapSection, found > 0);
  ui.mapSection.classList.toggle('map-section--tall', progress.finished);
  if (found > 0) renderMap();
}

// The map library is large, so it loads only once the first place is unlocked.
type MapLib = typeof import('../lib/map.ts');
let mapLib: Promise<MapLib> | null = null;
const loadMapLib = (): Promise<MapLib> => (mapLib ??= import('../lib/map.ts'));

function renderMap(): void {
  ui.mapCount.textContent = `${progress.unlocked.length} of ${hunt.count} unlocked`;
  loadMapLib()
    .then(drawMap)
    .catch((error: unknown) => {
      console.error('Map failed to load', error);
      ui.locateMessage.textContent = "The map didn't load. Directions still work.";
    });
}

function drawMap({ addPin, createMap, frame, pinElement, setRoute }: MapLib): void {
  const points: LngLat[] = progress.unlocked.map((p) => [p.lng, p.lat]);
  if (points.length === 0) return;
  huntMap ??= createMap(ui.mapContainer, points[points.length - 1], 15);
  const { map, ready } = huntMap;
  map.resize();

  for (const marker of markers) marker.remove();
  markers = progress.unlocked.map((place, i) => {
    const isLastPlace = i === hunt.count - 1;
    const isCurrent = i === progress.unlocked.length - 1 && !progress.finished;
    const variant = isLastPlace ? 'gift' : isCurrent ? 'current' : 'default';
    const element = pinElement(String(i + 1), variant, isCurrent ? 'large' : 'small');
    element.setAttribute('role', 'img');
    element.setAttribute('aria-label', `Place ${i + 1}: ${place.name}`);
    return addPin(map, [place.lng, place.lat], element);
  });

  void ready.then(() => {
    setRoute(map, points);
    frame(map, progress.finished ? points : points.slice(-2), 56);
  });
}

async function onSubmit(event: SubmitEvent): Promise<void> {
  event.preventDefault();
  if (checking) return;
  const value = ui.answer.value;
  if (value.trim() === '') {
    showAnswerError('Type the answer first.');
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
    showAnswerError("That's not the answer. Read the riddle again, or open the hint.");
    return;
  }
  progress = { ...progress, unlocked: [...progress.unlocked, unlocked] };
  saveProgress(progress);
  hintOpen = false;
  ui.answer.value = '';
  clearAnswerError();
  render();
  celebrate(ui.placeCard);
  window.scrollTo({ top: 0, behavior: 'smooth' });
  ui.placeName.focus({ preventScroll: true });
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

function onFoundGift(): void {
  progress = { ...progress, finished: true };
  saveProgress(progress);
  stopLocating();
  render();
  celebrate(ui.done);
  window.scrollTo({ top: 0, behavior: 'smooth' });
  ui.doneTitle.focus({ preventScroll: true });
}

function onStartOver(): void {
  if (Date.now() > resetArmedUntil) {
    resetArmedUntil = Date.now() + 4000;
    ui.startOver.textContent = 'Tap again to start over';
    setTimeout(() => {
      if (Date.now() >= resetArmedUntil) ui.startOver.textContent = 'Start over';
    }, 4100);
    return;
  }
  resetArmedUntil = 0;
  ui.startOver.textContent = 'Start over';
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
  ui.locateLabel.textContent = 'Show me';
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
    ui.locateMessage.textContent = "This phone can't share its location. Directions still work.";
    return;
  }
  const { map } = huntMap;
  ui.locate.setAttribute('aria-pressed', 'true');
  ui.locateLabel.textContent = 'Finding you…';
  let framed = false;
  watchId = navigator.geolocation.watchPosition(
    (position) => {
      const at: LngLat = [position.coords.longitude, position.coords.latitude];
      if (!youMarker) {
        const dot = el('div', { class: 'you-dot', attrs: { role: 'img', 'aria-label': 'You are here' } });
        youMarker = addPin(map, at, dot, { anchor: 'center' });
      } else {
        youMarker.setLngLat(at);
      }
      ui.locateLabel.textContent = 'Hide me';
      ui.locateMessage.textContent = '';
      const place = currentPlace();
      if (!framed && place) {
        framed = true;
        frame(map, [at, [place.lng, place.lat]], 56);
      }
    },
    (error) => {
      console.warn('Location error', error);
      stopLocating();
      ui.locateMessage.textContent =
        error.code === error.PERMISSION_DENIED
          ? 'Location is off for this page. You can turn it on in your browser settings, or use Directions.'
          : "Couldn't find your location. Try again outside, or use Directions.";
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
ui.foundGift.addEventListener('click', onFoundGift);
ui.startOver.addEventListener('click', onStartOver);
ui.locate.addEventListener('click', onLocate);
ui.retry.addEventListener('click', () => void boot());

void boot();
