import type { LonLat } from '@tb/core';

const R = 6_371_000;
const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

/** Poligono aproximando um circulo geodesico. Coordenadas [lon, lat], anel fechado. */
export function circlePolygon(center: LonLat, radiusM: number, steps = 64): GeoJSON.Polygon {
  const [lon, lat] = center;
  const d = radiusM / R;
  const φ1 = rad(lat);
  const λ1 = rad(lon);
  const ring: LonLat[] = [];
  for (let i = 0; i <= steps; i++) {
    const θ = (2 * Math.PI * (i % steps)) / steps;
    const φ2 = Math.asin(Math.sin(φ1) * Math.cos(d) + Math.cos(φ1) * Math.sin(d) * Math.cos(θ));
    const λ2 = λ1 + Math.atan2(Math.sin(θ) * Math.sin(d) * Math.cos(φ1), Math.cos(d) - Math.sin(φ1) * Math.sin(φ2));
    ring.push([Math.round(deg(λ2) * 1e6) / 1e6, Math.round(deg(φ2) * 1e6) / 1e6]);
  }
  return { type: 'Polygon', coordinates: [ring] };
}

/** [[west, south], [east, north]] de um circulo. */
export function circleBounds(center: LonLat, radiusM: number): [LonLat, LonLat] {
  const dLat = deg(radiusM / R);
  const dLon = dLat / Math.cos(rad(center[1]));
  return [
    [center[0] - dLon, center[1] - dLat],
    [center[0] + dLon, center[1] + dLat],
  ];
}

export const emptyFC = (): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features: [] });
