import 'maplibre-gl/dist/maplibre-gl.css';
import { type GeoJSONSource, LngLatBounds, Map as MapLibreMap, Marker, setWorkerUrl } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';

// MapLibre finds its worker next to its own file, which bundling breaks. Point it at the copied asset.
setWorkerUrl(workerUrl);

/** Free OpenStreetMap vector tiles, no API key. https://openfreemap.org */
export const MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';

export type LngLat = [number, number];

/** Repaints the grey Positron style in the app's blush palette. */
const FILL_COLORS: Record<string, string> = {
  park: '#DCEAD3',
  landcover_wood: '#D5E6CC',
  water: '#CDE1EC',
  landuse_residential: '#F2E7E2',
  building: '#EEE0DA',
  road_area_pier: '#F7EFEB',
};
const LINE_COLORS: Record<string, string> = {
  waterway: '#CDE1EC',
  road_pier: '#F7EFEB',
  highway_major_casing: '#EAD7D0',
  highway_motorway_casing: '#EAD7D0',
  highway_minor: '#FFFFFF',
  highway_path: '#FFFFFF',
};

function tintStyle(map: MapLibreMap): void {
  for (const layer of map.getStyle().layers ?? []) {
    if (layer.type === 'background') map.setPaintProperty(layer.id, 'background-color', '#F7EFEB');
    else if (layer.type === 'fill' && FILL_COLORS[layer.id]) map.setPaintProperty(layer.id, 'fill-color', FILL_COLORS[layer.id]);
    else if (layer.type === 'line' && LINE_COLORS[layer.id]) map.setPaintProperty(layer.id, 'line-color', LINE_COLORS[layer.id]);
    else if (layer.type === 'symbol' && layer.layout?.['text-field'] !== undefined) {
      map.setPaintProperty(layer.id, 'text-color', '#7A5562');
    }
  }
}

export interface HuntMap {
  map: MapLibreMap;
  /** Resolves once the style has loaded and sources can be added. */
  ready: Promise<void>;
}

export function createMap(container: HTMLElement, center: LngLat, zoom: number): HuntMap {
  const map = new MapLibreMap({
    container,
    style: MAP_STYLE_URL,
    center,
    zoom,
    attributionControl: { compact: true },
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
  });
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();
  // 'style.load' fires once the style is parsed; 'load' waits for every tile and can lag.
  const ready = new Promise<void>((resolve) => {
    map.once('style.load', () => {
      try {
        tintStyle(map);
      } catch (error) {
        console.warn('Could not tint the map style', error);
      }
      resolve();
    });
  });
  // MapLibre opens the credits once the tiles name their sources; fold them into the (i)
  // button after the first full render so they don't cover a small map. Tapping (i) shows them.
  map.once('idle', () => {
    const credits = container.querySelector('.maplibregl-ctrl-attrib');
    credits?.removeAttribute('open');
    credits?.classList.remove('maplibregl-compact-show');
  });

  map.on('error', (event) => console.warn('Map error', event.error));
  return { map, ready };
}

export type PinVariant = 'default' | 'current' | 'gift';

const HEART_PATH = 'M12 20s-7-4.4-7-9.4A3.9 3.9 0 0 1 12 8.3a3.9 3.9 0 0 1 7 2.3c0 5-7 9.4-7 9.4z';

/** A teardrop pin with a number (or a heart for the gift). */
export function pinElement(label: string, variant: PinVariant, size: 'small' | 'large' = 'large'): HTMLElement {
  const pin = document.createElement('div');
  pin.className = `pin pin--${variant} pin--${size}`;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 40 50');
  svg.setAttribute('aria-hidden', 'true');
  const drop = document.createElementNS(ns, 'path');
  drop.setAttribute('d', 'M20 48S37 30.5 37 19A17 17 0 0 0 3 19C3 30.5 20 48 20 48Z');
  drop.setAttribute('class', 'pin__drop');
  svg.append(drop);
  pin.append(svg);
  if (variant === 'gift') {
    const heart = document.createElementNS(ns, 'svg');
    heart.setAttribute('viewBox', '0 0 24 24');
    heart.setAttribute('class', 'pin__heart');
    heart.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', HEART_PATH);
    heart.append(path);
    pin.append(heart);
  } else {
    const text = document.createElement('span');
    text.className = 'pin__label';
    text.textContent = label;
    pin.append(text);
  }
  return pin;
}

export function addPin(
  map: MapLibreMap,
  at: LngLat,
  element: HTMLElement,
  options: { draggable?: boolean; anchor?: 'bottom' | 'center' } = {},
): Marker {
  return new Marker({ element, anchor: options.anchor ?? 'bottom', draggable: options.draggable ?? false })
    .setLngLat(at)
    .addTo(map);
}

const ROUTE_SOURCE = 'route';

/** Draws (or updates) the dotted line through the places. */
export function setRoute(map: MapLibreMap, points: LngLat[]): void {
  const data = {
    type: 'Feature' as const,
    properties: {},
    geometry: { type: 'LineString' as const, coordinates: points },
  };
  const source = map.getSource<GeoJSONSource>(ROUTE_SOURCE);
  if (source) {
    source.setData(data);
    return;
  }
  map.addSource(ROUTE_SOURCE, { type: 'geojson', data });
  map.addLayer({
    id: 'route-line',
    type: 'line',
    source: ROUTE_SOURCE,
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': '#C42D5E', 'line-width': 3.5, 'line-dasharray': [0.1, 2.4] },
  });
}

/** Moves the camera to show all points, or centres on a single one. */
export interface Insets {
  top: number;
  bottom: number;
  left: number;
  right: number;
}
export type Padding = number | Insets;

function toPadding(padding: Padding): Insets {
  return typeof padding === 'number' ? { top: padding, bottom: padding, left: padding, right: padding } : padding;
}

/** Centres a point inside the part of the map that isn't covered by overlays. */
export function focusOn(map: MapLibreMap, point: LngLat, padding: Padding, zoom?: number, animate = true): void {
  const pad = toPadding(padding);
  map.easeTo({
    center: point,
    zoom: zoom ?? map.getZoom(),
    offset: [(pad.left - pad.right) / 2, (pad.top - pad.bottom) / 2],
    duration: animate ? 700 : 0,
  });
}

export function frame(map: MapLibreMap, points: LngLat[], padding: Padding = 48, animate = true): void {
  if (points.length === 0) return;
  if (points.length === 1) {
    focusOn(map, points[0], padding, Math.max(map.getZoom(), 15.5), animate);
    return;
  }
  const bounds = new LngLatBounds(points[0], points[0]);
  for (const point of points) bounds.extend(point);
  map.fitBounds(bounds, { padding: toPadding(padding), maxZoom: 16.5, duration: animate ? 700 : 0 });
}
