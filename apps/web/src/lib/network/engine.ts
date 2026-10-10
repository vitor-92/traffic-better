import {
  accessToState,
  effectiveAccess,
  edgesOf,
  midpoint,
  offsetRight,
  roadRank,
  round6,
  validateProposal,
  type EdgeOverrides,
  type EdgeStat,
  type LonLat,
  type OverrideState,
  type RoadNetwork,
  type ValidationResult,
} from '@tb/core';

/**
 * Processamento puro da rede para o mapa. Roda no Web Worker (network.worker.ts) e,
 * se o worker nao puder ser criado, no main thread (client.ts).
 */

export const TWO_WAY_OFFSET_M = 3.5;

export type SegmentMeta = {
  id: string;
  wayId: number;
  from: string;
  to: string;
  name?: string;
  highway: string;
  junction?: string;
  lengthM: number;
  maxspeedKmh: { forward: number; backward: number };
  lanes: { forward: number; backward: number };
  original: OverrideState;
  flags: string[];
  mid: LonLat;
  a: LonLat; // primeiro ponto (vertice from)
  b: LonLat; // ultimo ponto (vertice to)
  bbox: [number, number, number, number];
};

export type NetworkSummary = {
  meta: SegmentMeta[];
  center: LonLat;
  radiusM: number;
  bbox: [number, number, number, number];
  osmSnapshot: string;
  vertices: number;
};

export type RenderResult = { edges: GeoJSON.FeatureCollection; closed: GeoJSON.FeatureCollection };
export type ValidateResult = { result: ValidationResult; problems: GeoJSON.FeatureCollection };
export type StatsResult = { base: GeoJSON.FeatureCollection; prop: GeoJSON.FeatureCollection };

const r6 = (c: LonLat[]): LonLat[] => c.map(([x, y]) => [round6(x), round6(y)]);

function bboxOf(c: LonLat[]): [number, number, number, number] {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const [x, y] of c) {
    if (x < w) w = x;
    if (x > e) e = x;
    if (y < s) s = y;
    if (y > n) n = y;
  }
  return [w, s, e, n];
}

export function summarize(net: RoadNetwork): NetworkSummary {
  return {
    meta: net.segments.map((s) => ({
      id: s.id,
      wayId: s.wayId,
      from: s.from,
      to: s.to,
      name: s.name,
      highway: s.highway,
      junction: s.junction,
      lengthM: s.lengthM,
      maxspeedKmh: s.maxspeedKmh,
      lanes: s.lanes,
      original: accessToState(s.access),
      flags: s.flags,
      mid: midpoint(s.geometry),
      a: s.geometry[0],
      b: s.geometry[s.geometry.length - 1],
      bbox: bboxOf(s.geometry),
    })),
    center: net.center,
    radiusM: net.radiusM,
    bbox: net.bbox,
    osmSnapshot: net.osmSnapshot,
    vertices: net.vertices.length,
  };
}

/**
 * Uma feature por ARESTA DIRIGIDA, geometria no sentido de trafego (a seta segue a ordem
 * das coordenadas). Mao dupla: cada sentido deslocado para a direita (Brasil).
 * Segmentos fechados vao para uma colecao propria (sem seta).
 */
export function renderEdges(net: RoadNetwork, overrides: EdgeOverrides): RenderResult {
  const edges: GeoJSON.Feature[] = [];
  const closed: GeoJSON.Feature[] = [];
  for (const seg of net.segments) {
    const acc = effectiveAccess(seg, overrides);
    const edited = seg.id in overrides && overrides[seg.id] !== accessToState(seg.access);
    const rank = roadRank(seg.highway);
    if (!acc.forward && !acc.backward) {
      closed.push({
        type: 'Feature',
        properties: { segmentId: seg.id, edited, rank },
        geometry: { type: 'LineString', coordinates: r6(seg.geometry) },
      });
      continue;
    }
    const twoWay = acc.forward && acc.backward;
    for (const e of edgesOf(seg, acc)) {
      const geom = twoWay ? offsetRight(e.geometry, TWO_WAY_OFFSET_M) : e.geometry;
      edges.push({
        type: 'Feature',
        properties: { id: e.id, segmentId: seg.id, twoWay, highway: seg.highway, rank, edited, flagged: seg.flags.length > 0 },
        geometry: { type: 'LineString', coordinates: r6(geom) },
      });
    }
  }
  return { edges: { type: 'FeatureCollection', features: edges }, closed: { type: 'FeatureCollection', features: closed } };
}

export function validate(net: RoadNetwork, overrides: EdgeOverrides): ValidateResult {
  const result = validateProposal(net, overrides);
  const vById = new Map(net.vertices.map((v) => [v.id, v]));
  const features: GeoJSON.Feature[] = [];
  const seen = new Set<string>();
  // erros primeiro: um vertice com erro e aviso aparece como erro
  const sorted = [...result.warnings].sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'error' ? -1 : 1));
  for (const w of sorted)
    for (const vid of w.vertexIds) {
      const v = vById.get(vid);
      if (!v || seen.has(vid)) continue;
      seen.add(vid);
      features.push({
        type: 'Feature',
        properties: { vertexId: vid, severity: w.severity, code: w.code },
        geometry: { type: 'Point', coordinates: [round6(v.lon), round6(v.lat)] },
      });
    }
  return { result, problems: { type: 'FeatureCollection', features } };
}

/** Velocidade simulada / velocidade livre (limite) da aresta. */
const ratioOf = (stat: EdgeStat | undefined, freeKmh: number) =>
  stat && freeKmh > 0 ? Math.round((stat.speedKmh / freeKmh) * 1000) / 1000 : null;

/** Features para o mapa de resultado: original (sem overrides) e proposta (com diferenca por aresta). */
export function renderStats(
  net: RoadNetwork,
  overrides: EdgeOverrides,
  stats: { base: Record<string, EdgeStat>; prop: Record<string, EdgeStat> },
): StatsResult {
  const build = (ov: EdgeOverrides, which: 'base' | 'prop') => {
    const features: GeoJSON.Feature[] = [];
    for (const seg of net.segments) {
      const acc = effectiveAccess(seg, ov);
      const twoWay = acc.forward && acc.backward;
      for (const e of edgesOf(seg, acc)) {
        const b = stats.base[e.id];
        const p = stats.prop[e.id];
        const own = which === 'base' ? b : p;
        const diff = b && p && b.speedKmh > 0 ? Math.round(((p.speedKmh - b.speedKmh) / b.speedKmh) * 1000) / 1000 : null;
        features.push({
          type: 'Feature',
          properties: {
            id: e.id,
            segmentId: seg.id,
            name: seg.name ?? '',
            rank: roadRank(seg.highway),
            freeKmh: e.speedKmh,
            speedBase: b ? Math.round(b.speedKmh * 10) / 10 : null,
            speedProp: p ? Math.round(p.speedKmh * 10) / 10 : null,
            flow: own ? own.flow : null,
            ratio: ratioOf(own, e.speedKmh),
            diff,
            edited: seg.id in overrides,
          },
          geometry: { type: 'LineString', coordinates: r6(twoWay ? offsetRight(e.geometry, TWO_WAY_OFFSET_M) : e.geometry) },
        });
      }
    }
    return { type: 'FeatureCollection' as const, features };
  };
  return { base: build({}, 'base'), prop: build(overrides, 'prop') };
}

// ---------- maquina de estado compartilhada por worker e fallback ----------

export type EngineRequest =
  | { type: 'load'; url: string }
  | { type: 'render'; overrides: EdgeOverrides }
  | { type: 'validate'; overrides: EdgeOverrides }
  | { type: 'stats'; overrides: EdgeOverrides; stats: { base: Record<string, EdgeStat>; prop: Record<string, EdgeStat> } };

export function createEngine() {
  let net: RoadNetwork | null = null;
  const need = () => {
    if (!net) throw new Error('rede nao carregada');
    return net;
  };
  return async (req: EngineRequest): Promise<unknown> => {
    switch (req.type) {
      case 'load': {
        const res = await fetch(req.url);
        if (!res.ok) {
          const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
          throw new Error(body?.error?.message ?? `Falha ao carregar a rede (HTTP ${res.status}).`);
        }
        net = (await res.json()) as RoadNetwork;
        return summarize(net);
      }
      case 'render':
        return renderEdges(need(), req.overrides);
      case 'validate':
        return validate(need(), req.overrides);
      case 'stats':
        return renderStats(need(), req.overrides, req.stats);
    }
  };
}
