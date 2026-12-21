import 'maplibre-gl/dist/maplibre-gl.css';
import { AttributionControl, type ExpressionSpecification, type GeoJSONSource, LngLatBounds, Map as MapLibreMap, Marker, setWorkerUrl } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { MARK_SVG } from './mark.ts';

// MapLibre finds its worker next to its own file, which bundling breaks. Point it at the copied asset.
setWorkerUrl(workerUrl);

/** Free OpenStreetMap vector tiles, no API key. https://openfreemap.org */
export const MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';

export type LngLat = [number, number];

/** MapLibre's own control texts (tooltips and screen-reader labels), in Czech. */
const LOCALE = {
  'AttributionControl.ToggleAttribution': 'Zobrazit zdroje mapy',
  'AttributionControl.MapFeedback': 'Nahlásit chybu v mapě',
  'Map.Title': 'Mapa',
  'Marker.Title': 'Značka na mapě',
  'Popup.Close': 'Zavřít',
};

/** The tile source's credit line, with its one English phrase in Czech. Licences ask for the links, not the wording. */
const CREDITS_CS =
  '<a href="https://openfreemap.org" target="_blank">OpenFreeMap</a> ' +
  '<a href="https://www.openmaptiles.org/" target="_blank">&copy; OpenMapTiles</a> ' +
  'Data z <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>';

/** Czech name where the map has one (Praha, Staré Město), else the local name. Positron prefers English. */
const CZECH_NAME: ['coalesce', ['get', string], ['get', string]] = ['coalesce', ['get', 'name:cs'], ['get', 'name']];

/** Paper, ink and faded-wash colours that repaint the grey Positron style as an old map. */
const LAND = '#E3CC9C';
const ROAD = '#F2E6C9';
const ROAD_EDGE = '#C4A774';
const RAIL = '#A88F66';
const LABEL = '#4A331D';
const LABEL_HALO = 'rgba(236, 220, 186, 0.9)';
const WATER_LABEL = '#2F4743';

type ColorProperty = 'background-color' | 'fill-color' | 'fill-outline-color' | 'line-color' | 'text-color' | 'text-halo-color';
type Paint = Partial<Record<ColorProperty, string>>;

/** Per-layer paint overrides, keyed by Positron layer id. Other text layers get the label colours. */
const SEPIA: Record<string, Paint> = {
  background: { 'background-color': LAND },
  park: { 'fill-color': '#D4CB93' },
  landcover_wood: { 'fill-color': '#CBC28A' },
  landcover_ice_shelf: { 'fill-color': '#EFE3C8' },
  landcover_glacier: { 'fill-color': '#EFE3C8' },
  water: { 'fill-color': '#B5BCA0' },
  waterway: { 'line-color': '#A9B195' },
  landuse_residential: { 'fill-color': '#DEC694' },
  building: { 'fill-color': '#D4B987', 'fill-outline-color': '#C2A472' },
  road_area_pier: { 'fill-color': LAND },
  road_pier: { 'line-color': LAND },
  'aeroway-area': { 'fill-color': '#E8D5AE' },
  'aeroway-taxiway': { 'line-color': ROAD },
  'aeroway-runway-casing': { 'line-color': ROAD_EDGE },
  'aeroway-runway': { 'line-color': ROAD },
  tunnel_motorway_casing: { 'line-color': '#CDB282' },
  tunnel_motorway_inner: { 'line-color': '#EADBB6' },
  highway_path: { 'line-color': '#EADBB8' },
  highway_minor: { 'line-color': ROAD },
  highway_major_casing: { 'line-color': ROAD_EDGE },
  highway_major_inner: { 'line-color': ROAD },
  highway_major_subtle: { 'line-color': 'rgba(196, 167, 116, 0.6)' },
  highway_motorway_casing: { 'line-color': ROAD_EDGE },
  highway_motorway_inner: { 'line-color': ROAD },
  highway_motorway_subtle: { 'line-color': 'rgba(196, 167, 116, 0.5)' },
  highway_motorway_bridge_casing: { 'line-color': ROAD_EDGE },
  highway_motorway_bridge_inner: { 'line-color': ROAD },
  railway_transit: { 'line-color': RAIL },
  railway_transit_dashline: { 'line-color': ROAD },
  railway_service: { 'line-color': RAIL },
  railway_service_dashline: { 'line-color': ROAD },
  railway: { 'line-color': RAIL },
  railway_dashline: { 'line-color': ROAD },
  boundary_2: { 'line-color': '#9C7F57' },
  boundary_3: { 'line-color': '#9C7F57' },
  boundary_disputed: { 'line-color': '#9C7F57' },
  waterway_line_label: { 'text-color': WATER_LABEL, 'text-halo-color': LABEL_HALO },
  water_name_point_label: { 'text-color': WATER_LABEL, 'text-halo-color': LABEL_HALO },
  water_name_line_label: { 'text-color': WATER_LABEL, 'text-halo-color': LABEL_HALO },
};

function tintStyle(map: MapLibreMap): void {
  for (const layer of map.getStyle().layers ?? []) {
    let paint = SEPIA[layer.id];
    if (!paint && layer.type === 'symbol' && layer.layout?.['text-field'] !== undefined) {
      paint = { 'text-color': LABEL, 'text-halo-color': LABEL_HALO };
    }
    for (const [property, value] of Object.entries(paint ?? {}) as [ColorProperty, string][]) {
      map.setPaintProperty(layer.id, property, value);
    }
    // Road shields show numbers (`ref`); every other label shows a name.
    if (layer.type === 'symbol' && JSON.stringify(layer.layout?.['text-field'] ?? '').includes('name')) {
      map.setLayoutProperty(layer.id, 'text-field', CZECH_NAME);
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
    locale: LOCALE,
    attributionControl: false,
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
  });
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();
  // Swap in the Czech credit as soon as the tiles describe themselves. This listener is added
  // before the credits control, so the control reads the Czech text.
  map.on('sourcedata', (event) => {
    if (event.sourceDataType !== 'metadata' || event.sourceId !== 'openmaptiles') return;
    const source = map.getSource(event.sourceId);
    if (source && source.attribution !== CREDITS_CS) source.attribution = CREDITS_CS;
  });
  map.addControl(new AttributionControl({ compact: true }));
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

export type PinVariant = 'default' | 'gift';

/** A place marker: an inked number on paper, or the seal for the gift. */
export function pinElement(label: string, variant: PinVariant, size: 'small' | 'large' = 'large'): HTMLElement {
  const pin = document.createElement('div');
  pin.className = `pin pin--${variant} pin--${size}`;
  if (variant === 'gift') {
    pin.innerHTML = MARK_SVG;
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
  options: { draggable?: boolean } = {},
): Marker {
  return new Marker({ element, anchor: 'center', draggable: options.draggable ?? false })
    .setLngLat(at)
    .addTo(map);
}

const ROUTE_SOURCE = 'route';

/** Draws (or updates) the dotted ink trail through the places. */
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
    paint: { 'line-color': '#2E1F12', 'line-width': 3.5, 'line-dasharray': [0.1, 2.4] },
  });
}

const MARK_SOURCE = 'mark';
/** Half the length of each stroke of the big X, in metres; enough to cover a building and its grounds. */
const MARK_ARM_M = 50;
const METRES_PER_DEGREE = 111_320;

/** The two strokes of the big X centred on a point. */
function markStrokes(center: LngLat, armMetres = MARK_ARM_M): LngLat[][] {
  const [lng, lat] = center;
  const d = armMetres * Math.SQRT1_2;
  const dLat = d / METRES_PER_DEGREE;
  const dLng = d / (METRES_PER_DEGREE * Math.cos((lat * Math.PI) / 180));
  return [
    [
      [lng - dLng, lat + dLat],
      [lng + dLng, lat - dLat],
    ],
    [
      [lng + dLng, lat + dLat],
      [lng - dLng, lat - dLat],
    ],
  ];
}

/** A line width that stays the same number of metres on the ground at every zoom, never thinner than 1.5px. */
function groundWidth(metres: number, lat: number): ExpressionSpecification {
  const metresPerPixelAtZoom0 = 78_271.5 * Math.cos((lat * Math.PI) / 180);
  const px = (zoom: number) => (metres * 2 ** zoom) / metresPerPixelAtZoom0;
  return ['interpolate', ['exponential', 2], ['zoom'], 10, 1.5, 14, Math.max(1.5, px(14)), 22, px(22)];
}

/** Paints the big red X over a spot, like on an old map, or moves or removes it. It sits under the route. */
export function setMark(map: MapLibreMap, center: LngLat | null): void {
  const data = {
    type: 'Feature' as const,
    properties: {},
    geometry: { type: 'MultiLineString' as const, coordinates: center ? markStrokes(center) : [] },
  };
  const source = map.getSource<GeoJSONSource>(MARK_SOURCE);
  if (source) {
    source.setData(data);
    return;
  }
  map.addSource(MARK_SOURCE, { type: 'geojson', data });
  const lat = center ? center[1] : 50;
  const below = map.getLayer('route-line') ? 'route-line' : undefined;
  const layout = { 'line-cap': 'round' as const };
  map.addLayer(
    { id: 'mark-edge', type: 'line', source: MARK_SOURCE, layout, paint: { 'line-color': '#F5EBD3', 'line-width': groundWidth(14, lat) } },
    below,
  );
  map.addLayer(
    { id: 'mark-ink', type: 'line', source: MARK_SOURCE, layout, paint: { 'line-color': '#8E2A1E', 'line-width': groundWidth(9, lat) } },
    below,
  );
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
