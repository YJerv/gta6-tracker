/**
 * Our own viewer for GTAVIMap's published day tiles and location coordinates.
 * The numbers below are the tile grid those files use, so a point lands on the
 * same pixel their map uses. This file does not include their interface code.
 */

export const GTAVI_URL = "https://jeanropke.github.io/GTAVIMap/";
export const GTAVI_CREDIT = "Map and location data: GTAVIMap by jeanropke";
export const TILE_BASE = "https://map-tiles.b-cdn.net/assets/gtavi/day";

export const MIN_ZOOM = 8;
export const MAX_ZOOM = 17;

/** Web-mercator bounds of the published day tiles. */
export const MAP_BOUNDS = {
  minLng: -1.40625,
  minLat: 0,
  maxLng: 0,
  maxLat: 1.4061088354351563,
};

const GRID = {
  baseZoom: 8,
  originX: 127,
  originY: 127,
  left: -15872,
  top: 13312,
  size: 24576,
};

const PALETTE = ["#ff4f9a", "#ff8a3d", "#b07cff", "#7dffc3", "#ffd56a", "#ff9b73", "#8eb6ff", "#ffb4c8"];

export function tileUrl(zoom, x, y) {
  return `${TILE_BASE}/${zoom}/${x}_${y}.jpg`;
}

/** GTAVIMap game coordinates to the longitude and latitude of the day tiles. */
export function gameToLngLat(x, y) {
  const n = 2 ** GRID.baseZoom;
  const r = (GRID.originX + (x - GRID.left) / GRID.size) / n;
  const i = (GRID.originY + (GRID.top - y) / GRID.size) / n;
  return {
    lng: r * 360 - 180,
    lat: Math.atan(Math.sinh(Math.PI * (1 - 2 * i))) * 180 / Math.PI,
  };
}

export function lngLatToTile(lng, lat, zoom) {
  const n = 2 ** zoom;
  const tx = ((lng + 180) / 360) * n;
  const sine = Math.sin((lat * Math.PI) / 180);
  const ty = (0.5 - Math.log((1 + sine) / (1 - sine)) / (4 * Math.PI)) * n;
  return { tx, ty };
}

export function mapCenter(zoom = 9) {
  const lng = (MAP_BOUNDS.minLng + MAP_BOUNDS.maxLng) / 2;
  const lat = (MAP_BOUNDS.minLat + MAP_BOUNDS.maxLat) / 2;
  return { zoom, ...lngLatToTile(lng, lat, zoom) };
}

export function categoryColor(key) {
  let hash = 0;
  const text = String(key || "");
  for (let i = 0; i < text.length; i += 1) hash = (hash * 33 + text.charCodeAt(i)) >>> 0;
  return PALETTE[hash % PALETTE.length];
}

export function filterPois(items, ui, doneIds, favIds) {
  const hidden = new Set(ui?.hidden || []);
  const query = String(ui?.q || "").trim().toLowerCase();
  const done = doneIds instanceof Set ? doneIds : new Set(doneIds || []);
  const fav = favIds instanceof Set ? favIds : new Set(favIds || []);
  return (items || []).filter((item) => {
    if (hidden.has(item.categoryKey)) return false;
    if (ui?.hideDone && done.has(item.id)) return false;
    if (ui?.favOnly && !fav.has(item.id)) return false;
    if (!query) return true;
    return item.name.toLowerCase().includes(query) || item.category.toLowerCase().includes(query);
  });
}

export function clampView(view, width, height) {
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, view.zoom));
  const nw = lngLatToTile(MAP_BOUNDS.minLng, MAP_BOUNDS.maxLat, zoom);
  const se = lngLatToTile(MAP_BOUNDS.maxLng, MAP_BOUNDS.minLat, zoom);
  const minX = Math.min(nw.tx, se.tx);
  const maxX = Math.max(nw.tx, se.tx);
  const minY = Math.min(nw.ty, se.ty);
  const maxY = Math.max(nw.ty, se.ty);
  const padX = width > 0 ? width / 512 : 0;
  const padY = height > 0 ? height / 512 : 0;
  return {
    zoom,
    tx: Math.min(maxX + padX, Math.max(minX - padX, view.tx)),
    ty: Math.min(maxY + padY, Math.max(minY - padY, view.ty)),
  };
}
