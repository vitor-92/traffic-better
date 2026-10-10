import type { LonLat } from './types';

const R = 6_371_000;
const rad = (d: number) => (d * Math.PI) / 180;

export function haversineM(a: LonLat, b: LonLat): number {
  const dLat = rad(b[1] - a[1]);
  const dLon = rad(b[0] - a[0]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function lineLengthM(coords: LonLat[]): number {
  let s = 0;
  for (let i = 1; i < coords.length; i++) s += haversineM(coords[i - 1], coords[i]);
  return s;
}

export function midpoint(coords: LonLat[]): LonLat {
  const total = lineLengthM(coords);
  let acc = 0;
  for (let i = 1; i < coords.length; i++) {
    const d = haversineM(coords[i - 1], coords[i]);
    if (acc + d >= total / 2 && d > 0) {
      const t = (total / 2 - acc) / d;
      return [
        coords[i - 1][0] + t * (coords[i][0] - coords[i - 1][0]),
        coords[i - 1][1] + t * (coords[i][1] - coords[i - 1][1]),
      ];
    }
    acc += d;
  }
  return coords[0];
}

/** Projecao local equiretangular em metros em torno de `origin` (suficiente ate ~20 km). */
export function makeLocalProjection(origin: LonLat) {
  const k = Math.cos(rad(origin[1]));
  return {
    toXY: ([lon, lat]: LonLat): [number, number] => [rad(lon - origin[0]) * R * k, rad(lat - origin[1]) * R],
  };
}

/** Desloca uma linha para a DIREITA do seu sentido, em metros (Brasil dirige pela direita). */
export function offsetRight(coords: LonLat[], meters: number): LonLat[] {
  if (coords.length < 2) return coords;
  const k = Math.cos(rad(coords[0][1]));
  const mPerDegLat = (Math.PI / 180) * R;
  const mPerDegLon = mPerDegLat * k;
  const xy = coords.map(([lon, lat]) => [lon * mPerDegLon, lat * mPerDegLat] as [number, number]);
  const out: LonLat[] = [];
  for (let i = 0; i < xy.length; i++) {
    const p = xy[Math.max(0, i - 1)];
    const n = xy[Math.min(xy.length - 1, i + 1)];
    let dx = n[0] - p[0];
    let dy = n[1] - p[1];
    const len = Math.hypot(dx, dy) || 1;
    dx /= len;
    dy /= len;
    // normal a direita de (dx, dy) = (dy, -dx)
    const x = xy[i][0] + dy * meters;
    const y = xy[i][1] - dx * meters;
    out.push([x / mPerDegLon, y / mPerDegLat]);
  }
  return out;
}

export function round6(n: number): number {
  return Math.round(n * 1e6) / 1e6;
}
