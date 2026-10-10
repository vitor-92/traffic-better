import { haversineM, midpoint } from './geo';
import { makeRng, makeWeightedSampler } from './rng';
import { roadRank } from './osm/tags';
import { effectiveEdges } from './graph/edges';
import { scc } from './graph/validate';
import type { DemandSpec, EdgeOverrides, LonLat, RoadNetwork, Segment } from './types';

/**
 * Viagens sao definidas por SEGMENTO (rede base), nao por aresta. Assim original e proposta
 * recebem exatamente as mesmas viagens; cada cenario so resolve qual aresta usar.
 */
export type Trip = {
  id: string;
  fromSegment: string;
  toSegment: string;
  departS: number;
  source: string; // 'bg' | flow id
};

const HOME = new Set(['residential', 'living_street', 'unclassified']);
const MIN_TRIP_M = 600;
const DETERRENCE_M = 2500; // f(d) = exp(-d / 2,5 km): maioria das viagens urbanas de carro < 10 km

type SegInfo = { seg: Segment; mid: LonLat };

/** Estimativa inicial de volume de fundo (veic/h) antes da calibracao: proporcional a faixa-km. */
export function initialBackgroundVph(net: RoadNetwork): number {
  let laneKm = 0;
  for (const s of net.segments) {
    const lanes = (s.access.forward ? s.lanes.forward : 0) + (s.access.backward ? s.lanes.backward : 0);
    laneKm += (lanes * s.lengthM) / 1000;
  }
  return Math.round(Math.min(20000, Math.max(200, laneKm * 12)));
}

export function generateTrips(
  net: RoadNetwork,
  spec: DemandSpec,
  opts: { seed: number; backgroundVph: number },
): Trip[] {
  const infos: SegInfo[] = net.segments.map((seg) => ({ seg, mid: midpoint(seg.geometry) }));
  const trips: Trip[] = [];
  const durS = spec.durationMinutes * 60;
  const rng = makeRng('demand', opts.seed);

  // Fundo: modelo gravitacional simples.
  // Producao ~ km de rua residencial (casas). Atracao ~ km de via * hierarquia (comercio/servicos)
  // com reforco perto do centro da regiao.
  const center = net.center;
  const prod = makeWeightedSampler(infos, (i) => (HOME.has(i.seg.highway) ? i.seg.lengthM : i.seg.lengthM * 0.15));
  const attr = makeWeightedSampler(infos, (i) => {
    const d = haversineM(center, i.mid);
    return i.seg.lengthM * (1 + roadRank(i.seg.highway)) * (0.4 + Math.exp(-d / Math.max(1500, net.radiusM / 2)));
  });
  const [w, s, e, n] = net.bbox;
  const minTrip = Math.min(MIN_TRIP_M, 0.3 * haversineM([w, s], [e, n]));
  const nBg = Math.round((opts.backgroundVph * spec.backgroundScale * durS) / 3600);
  for (let k = 0; k < nBg; k++) {
    const o = prod.sample(rng);
    if (!o) break;
    // escolhe destino entre 24 candidatos por atracao, ponderado pela distancia
    let best: SegInfo | undefined;
    let bestW = -1;
    for (let c = 0; c < 24; c++) {
      const d = attr.sample(rng)!;
      const dist = haversineM(o.mid, d.mid);
      if (dist < minTrip) continue;
      const w = Math.exp(-dist / DETERRENCE_M) * rng();
      if (w > bestW) [best, bestW] = [d, w];
    }
    if (!best) continue;
    trips.push({ id: `bg${k}`, fromSegment: o.seg.id, toSegment: best.seg.id, departS: Math.floor(rng() * durS), source: 'bg' });
  }

  // Fluxos desenhados pelo usuario: zona -> zona.
  const zoneSegs = new Map(
    spec.zones.map((z) => [z.id, infos.filter((i) => haversineM(z.center, i.mid) <= z.radiusM)]),
  );
  for (const f of spec.flows) {
    const from = zoneSegs.get(f.from) ?? [];
    const to = zoneSegs.get(f.to) ?? [];
    if (!from.length || !to.length) continue;
    const ps = makeWeightedSampler(from, (i) => i.seg.lengthM);
    const as = makeWeightedSampler(to, (i) => i.seg.lengthM);
    const r = makeRng('flow', f.id, opts.seed);
    const n = Math.round((f.vehiclesPerHour * durS) / 3600);
    for (let k = 0; k < n; k++) {
      const o = ps.sample(r)!;
      const d = as.sample(r)!;
      if (o.seg.id === d.seg.id) continue;
      trips.push({ id: `${f.id}_${k}`, fromSegment: o.seg.id, toSegment: d.seg.id, departS: Math.floor(r() * durS), source: f.id });
    }
  }

  trips.sort((a, b) => a.departS - b.departS || (a.id < b.id ? -1 : 1));
  return trips;
}

export function zonesWithoutRoads(net: RoadNetwork, spec: DemandSpec): string[] {
  return spec.zones
    .filter((z) => !net.segments.some((s) => haversineM(z.center, midpoint(s.geometry)) <= z.radiusM))
    .map((z) => z.id);
}

/**
 * Resolve o segmento de uma viagem para uma aresta do cenario que pertence ao maior componente
 * fortemente conexo (da para chegar e sair). Beco sem saida de mao unica, trecho fechado ou ilhado:
 * usa o segmento valido mais proximo (deterministico). Sem isso o carro nasce num beco e nunca sai.
 */
export function makeEdgeResolver(net: RoadNetwork, overrides: EdgeOverrides) {
  const edges = effectiveEdges(net, overrides);
  const idx = new Map(net.vertices.map((v, i) => [v.id, i]));
  const adj: number[][] = net.vertices.map(() => []);
  const radj: number[][] = net.vertices.map(() => []);
  for (const e of edges) {
    adj[idx.get(e.from)!].push(idx.get(e.to)!);
    radj[idx.get(e.to)!].push(idx.get(e.from)!);
  }
  const comp = scc(net.vertices.length, adj, radj);
  const size = new Map<number, number>();
  for (const c of comp) size.set(c, (size.get(c) ?? 0) + 1);
  let main = -1;
  for (const [c, n] of size) if (main === -1 || n > size.get(main)!) main = c;
  const inMain = (e: { from: string; to: string }) => comp[idx.get(e.from)!] === main && comp[idx.get(e.to)!] === main;

  // segmento -> aresta valida (prefere o sentido da way)
  const valid = new Map<string, string>();
  for (const e of edges) if (inMain(e) && (!valid.has(e.segmentId) || e.dir === 'f')) valid.set(e.segmentId, e.id);
  const candidates = net.segments.filter((s) => valid.has(s.id)).map((s) => ({ id: s.id, mid: midpoint(s.geometry) }));
  const mids = new Map(net.segments.map((s) => [s.id, midpoint(s.geometry)]));
  const cache = new Map<string, string>();
  return (segmentId: string): string | undefined => {
    const direct = valid.get(segmentId);
    if (direct) return direct;
    const hit = cache.get(segmentId);
    if (hit) return hit;
    const m = mids.get(segmentId);
    if (!m) return undefined;
    let best = Infinity;
    let pick: string | undefined;
    for (const c of candidates) {
      const d = haversineM(m, c.mid);
      if (d < best) [best, pick] = [d, c.id];
    }
    if (!pick) return undefined;
    const id = valid.get(pick)!;
    cache.set(segmentId, id);
    return id;
  };
}
