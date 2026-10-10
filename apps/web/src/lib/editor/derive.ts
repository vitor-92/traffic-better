import { isOfficialRequest, type DemandSpec, type EdgeOverrides, type LonLat, type OverrideState, type ProfileMix } from '@tb/core';
import { circlePolygon } from '../geo';
import type { SegmentMeta } from '../network/engine';
import type { DemandDraft } from './store';

/** Derivacoes puras do estado do editor (sem React). */

export function boundsOf(points: LonLat[]): [LonLat, LonLat] | null {
  if (!points.length) return null;
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const [x, y] of points) {
    w = Math.min(w, x);
    e = Math.max(e, x);
    s = Math.min(s, y);
    n = Math.max(n, y);
  }
  // evita zoom infinito em um ponto so
  const pad = 0.0015;
  return [
    [w - pad, s - pad],
    [e + pad, n + pad],
  ];
}

export function segmentBounds(metas: SegmentMeta[]): [LonLat, LonLat] | null {
  return boundsOf(metas.flatMap((m) => [[m.bbox[0], m.bbox[1]] as LonLat, [m.bbox[2], m.bbox[3]] as LonLat]));
}

export function changeStats(overrides: EdgeOverrides, metaById: Map<string, SegmentMeta>) {
  let km = 0;
  let orphans = 0;
  for (const id of Object.keys(overrides)) {
    const m = metaById.get(id);
    if (m) km += m.lengthM / 1000;
    else orphans++;
  }
  return { count: Object.keys(overrides).length, km, orphans };
}

export function selEndsFC(meta: SegmentMeta | undefined): GeoJSON.FeatureCollection {
  if (!meta) return { type: 'FeatureCollection', features: [] };
  return {
    type: 'FeatureCollection',
    features: [
      { type: 'Feature', properties: { label: 'A' }, geometry: { type: 'Point', coordinates: meta.a } },
      { type: 'Feature', properties: { label: 'B' }, geometry: { type: 'Point', coordinates: meta.b } },
    ],
  };
}

export function demandFCs(d: DemandDraft) {
  const byId = new Map(d.zones.map((z) => [z.id, z]));
  const zones: GeoJSON.FeatureCollection = {
    type: 'FeatureCollection',
    features: d.zones.map((z) => ({ type: 'Feature', properties: { id: z.id, name: z.name }, geometry: circlePolygon(z.center, z.radiusM, 48) })),
  };
  const flows: GeoJSON.FeatureCollection = {
    type: 'FeatureCollection',
    features: d.flows
      .filter((f) => byId.has(f.from) && byId.has(f.to))
      .map((f) => ({
        type: 'Feature',
        properties: { id: f.id, vph: f.vehiclesPerHour },
        geometry: { type: 'LineString', coordinates: [byId.get(f.from)!.center, byId.get(f.to)!.center] },
      })),
  };
  return { zones, flows };
}

export function mixSum(mix: ProfileMix): number {
  return Math.round(Object.values(mix).reduce((a, b) => a + b, 0) * 10) / 10;
}

export function sameMix(a: ProfileMix, b: ProfileMix): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) if (Math.abs((a[k] ?? 0) - (b[k] ?? 0)) > 1e-9) return false;
  return true;
}

/** So o cenario oficial entra no ranking: mix padrao, fundo x1, sem fluxos, OFFICIAL_SEEDS seeds. */
export function isOfficialScenario(p: { mixIsDefault: boolean; demand: Pick<DemandSpec, 'backgroundScale' | 'flows'>; seeds: number }) {
  return isOfficialRequest(p, p.mixIsDefault); // mesma regra do worker (@tb/core)
}

export function originalsOf(meta: SegmentMeta[]): Record<string, OverrideState> {
  return Object.fromEntries(meta.map((m) => [m.id, m.original]));
}
