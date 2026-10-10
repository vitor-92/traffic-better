import { CAR_HIGHWAYS_FULL, CAR_HIGHWAYS_MAJOR } from './tags';

export type BBox = { south: number; west: number; north: number; east: number };
export type Tile = { z: number; x: number; y: number };

const R = 6_371_000;
export const IMPORT_ZOOM = 13;
export const MAX_RADIUS_M = 10_000;
export const FULL_DETAIL_RADIUS_M = 3_000;
export const MAX_TILES = 40;

export function bboxFromRadius(lat: number, lon: number, radiusM: number): BBox {
  const dLat = (radiusM / R) * (180 / Math.PI);
  const dLon = dLat / Math.cos((lat * Math.PI) / 180);
  return { south: lat - dLat, north: lat + dLat, west: lon - dLon, east: lon + dLon };
}

const lon2x = (lon: number, n: number) => Math.floor(((lon + 180) / 360) * n);
const lat2y = (lat: number, n: number) => {
  const r = (lat * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n);
};

export function tilesForBBox(b: BBox, z = IMPORT_ZOOM): Tile[] {
  const n = 2 ** z;
  const tiles: Tile[] = [];
  for (let x = lon2x(b.west, n); x <= lon2x(b.east, n); x++)
    for (let y = lat2y(b.north, n); y <= lat2y(b.south, n); y++) tiles.push({ z, x, y });
  return tiles;
}

export function tileToBBox({ z, x, y }: Tile): BBox {
  const n = 2 ** z;
  const lon = (v: number) => (v / n) * 360 - 180;
  const lat = (v: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * v) / n))) * 180) / Math.PI;
  return { west: lon(x), east: lon(x + 1), north: lat(y), south: lat(y + 1) };
}

export const children = ({ z, x, y }: Tile): Tile[] => [
  { z: z + 1, x: 2 * x, y: 2 * y },
  { z: z + 1, x: 2 * x + 1, y: 2 * y },
  { z: z + 1, x: 2 * x, y: 2 * y + 1 },
  { z: z + 1, x: 2 * x + 1, y: 2 * y + 1 },
];

/** Distancia minima (m) do centro ate a bbox do tile; 0 se dentro. */
export function distanceToBBoxM(lat: number, lon: number, b: BBox): number {
  const cLat = Math.min(Math.max(lat, b.south), b.north);
  const cLon = Math.min(Math.max(lon, b.west), b.east);
  const dy = ((cLat - lat) * Math.PI * R) / 180;
  const dx = ((cLon - lon) * Math.PI * R * Math.cos((lat * Math.PI) / 180)) / 180;
  return Math.hypot(dx, dy);
}

/** Tiles que intersectam o circulo, com nivel de detalhe por anel. */
export function planImport(lat: number, lon: number, radiusM: number) {
  const r = Math.min(radiusM, MAX_RADIUS_M);
  return tilesForBBox(bboxFromRadius(lat, lon, r))
    .filter((t) => distanceToBBoxM(lat, lon, tileToBBox(t)) <= r)
    .map((t) => ({
      tile: t,
      detail: distanceToBBoxM(lat, lon, tileToBBox(t)) <= FULL_DETAIL_RADIUS_M ? ('full' as const) : ('major' as const),
    }));
}

export type Detail = 'full' | 'major';

export function buildOverpassQuery(b: BBox, detail: Detail): string {
  const list = (detail === 'full' ? CAR_HIGHWAYS_FULL : CAR_HIGHWAYS_MAJOR).join('|');
  const bb = `${b.south},${b.west},${b.north},${b.east}`;
  return [
    '[out:json][timeout:120];',
    `way["highway"~"^(${list})$"]["area"!="yes"](${bb})->.w;`,
    '.w out body geom qt;',
    'node(w.w)[highway~"^(traffic_signals|stop|give_way)$"];',
    'out body qt;',
    `rel["type"="restriction"](${bb});`,
    'out body qt;',
  ].join('\n');
}

export const tileKey = (t: Tile, detail: Detail, filterVersion: string) =>
  `${t.z}-${t.x}-${t.y}-${detail}-${filterVersion}`;
