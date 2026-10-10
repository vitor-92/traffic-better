import { haversineM, lineLengthM, round6 } from '../geo';
import type { LonLat, Restriction, RoadNetwork, Segment, Vertex, VertexControl } from '../types';
import { carAccess, FILTER_VERSION, isCarHighway, lanesOf, speedsKmh, type Tags } from './tags';

export type OsmWay = {
  type: 'way';
  id: number;
  nodes: number[];
  geometry: { lat: number; lon: number }[];
  tags?: Tags;
};
export type OsmNode = { type: 'node'; id: number; lat: number; lon: number; tags?: Tags };
export type OsmRelation = {
  type: 'relation';
  id: number;
  members: { type: 'node' | 'way' | 'relation'; ref: number; role: string }[];
  tags?: Tags;
};
export type OsmElement = OsmWay | OsmNode | OsmRelation;
export type OverpassJson = { osm3s?: { timestamp_osm_base?: string }; elements: OsmElement[]; remark?: string };

export function mergeOverpass(parts: OverpassJson[]): OverpassJson {
  const seen = new Map<string, OsmElement>();
  let ts: string | undefined;
  for (const p of parts) {
    const t = p.osm3s?.timestamp_osm_base;
    if (t && (!ts || t > ts)) ts = t;
    for (const e of p.elements) seen.set(`${e.type}/${e.id}`, e);
  }
  return { osm3s: { timestamp_osm_base: ts }, elements: [...seen.values()] };
}

const vid = (n: number) => `n${n}`;

export type BuildOptions = { center: LonLat; radiusM: number; osmSnapshot?: string };

/** Monta o grafo uma vez, sobre o merge de todos os tiles. */
export function buildNetwork(osm: OverpassJson, opts: BuildOptions): RoadNetwork {
  const { center, radiusM } = opts;
  const controls = new Map<number, VertexControl>();
  const relations: OsmRelation[] = [];
  const ways: OsmWay[] = [];

  for (const e of osm.elements) {
    if (e.type === 'node') {
      const h = e.tags?.highway;
      if (h === 'traffic_signals' || h === 'stop' || h === 'give_way') controls.set(e.id, h);
    } else if (e.type === 'relation') {
      if (e.tags?.type === 'restriction') relations.push(e);
    } else if (e.type === 'way') {
      const tags = e.tags ?? {};
      if (!isCarHighway(tags)) continue;
      if (!e.geometry || e.geometry.length !== e.nodes.length || e.nodes.length < 2) continue;
      const acc = carAccess(tags);
      if (!acc.forward && !acc.backward) continue;
      // recorte: way entra inteira se algum ponto esta dentro do raio
      if (!e.geometry.some((g) => haversineM(center, [g.lon, g.lat]) <= radiusM)) continue;
      ways.push(e);
    }
  }
  ways.sort((a, b) => a.id - b.id); // determinismo

  const coord = new Map<number, LonLat>();
  const usage = new Map<number, number>();
  const isVertex = new Set<number>();
  for (const w of ways) {
    w.nodes.forEach((n, i) => coord.set(n, [round6(w.geometry[i].lon), round6(w.geometry[i].lat)]));
    for (const n of new Set(w.nodes)) usage.set(n, (usage.get(n) ?? 0) + 1);
    isVertex.add(w.nodes[0]);
    isVertex.add(w.nodes[w.nodes.length - 1]);
  }
  for (const [n, c] of usage) if (c >= 2 || controls.has(n)) isVertex.add(n);

  const split = () => {
    const out: { way: OsmWay; nodes: number[] }[] = [];
    for (const w of ways) {
      let start = 0;
      for (let i = 1; i < w.nodes.length; i++) {
        if (isVertex.has(w.nodes[i]) || i === w.nodes.length - 1) {
          out.push({ way: w, nodes: w.nodes.slice(start, i + 1) });
          start = i;
        }
      }
    }
    return out;
  };

  // Laco (from == to) e pares paralelos quebram o grafo do simulador: promover no do meio a vertice.
  let pieces = split();
  for (let pass = 0; pass < 2; pass++) {
    const pairs = new Set<string>();
    let changed = false;
    for (const p of pieces) {
      const a = p.nodes[0];
      const b = p.nodes[p.nodes.length - 1];
      const key = a < b ? `${a}-${b}` : `${b}-${a}`;
      const dup = pairs.has(key);
      pairs.add(key);
      if ((a === b || dup) && p.nodes.length > 2) {
        isVertex.add(p.nodes[Math.floor(p.nodes.length / 2)]);
        changed = true;
      }
    }
    if (!changed) break;
    pieces = split();
  }

  const segments: Segment[] = [];
  const segIds = new Set<string>();
  const pairSeen = new Map<string, Segment>();
  for (const { way, nodes } of pieces) {
    const a = nodes[0];
    const b = nodes[nodes.length - 1];
    if (a === b) continue;
    const pair = a < b ? `${a}-${b}` : `${b}-${a}`;
    const tags = way.tags ?? {};
    const acc = carAccess(tags);
    const kept = pairSeen.get(pair);
    if (kept) {
      // paralelo sem no intermediario: funde o acesso no segmento ja existente (nao perde sentido)
      const same = kept.from === vid(a);
      if (acc.forward) kept.access[same ? 'forward' : 'backward'] = true;
      if (acc.backward) kept.access[same ? 'backward' : 'forward'] = true;
      continue;
    }
    const geometry = nodes.map((n) => coord.get(n)!);
    const lengthM = lineLengthM(geometry);
    if (!(lengthM > 0)) continue;
    const sp = speedsKmh(tags);
    const ln = lanesOf(tags, acc);
    const flags = [...acc.flags];
    if (sp.estimated) flags.push('speed-estimated');
    if (ln.estimated) flags.push('lanes-estimated');
    let id = `seg:${way.id}:${a}:${b}`;
    for (let k = 2; segIds.has(id); k++) id = `seg:${way.id}:${a}:${b}:${k}`;
    segIds.add(id);
    const seg: Segment = {
      id,
      wayId: way.id,
      from: vid(a),
      to: vid(b),
      geometry,
      lengthM: Math.round(lengthM * 10) / 10,
      highway: tags.highway!,
      name: tags.name,
      junction: tags.junction,
      maxspeedKmh: { forward: sp.forward, backward: sp.backward },
      lanes: { forward: ln.forward, backward: ln.backward },
      access: { forward: acc.forward, backward: acc.backward },
      flags,
    };
    pairSeen.set(pair, seg);
    segments.push(seg);
  }

  const usedVertices = new Set<string>();
  for (const s of segments) {
    usedVertices.add(s.from);
    usedVertices.add(s.to);
  }
  const vertices: Vertex[] = [...isVertex]
    .filter((n) => usedVertices.has(vid(n)))
    .sort((x, y) => x - y)
    .map((n) => ({ id: vid(n), lon: coord.get(n)![0], lat: coord.get(n)![1], control: controls.get(n) ?? 'none' }));

  const restrictions = buildRestrictions(relations, segments);

  let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity;
  for (const v of vertices) {
    west = Math.min(west, v.lon); east = Math.max(east, v.lon);
    south = Math.min(south, v.lat); north = Math.max(north, v.lat);
  }

  return {
    version: 1,
    osmSnapshot: opts.osmSnapshot ?? osm.osm3s?.timestamp_osm_base ?? 'unknown',
    filterVersion: FILTER_VERSION,
    bbox: [west, south, east, north],
    center,
    radiusM,
    vertices,
    segments,
    restrictions,
  };
}

function buildRestrictions(relations: OsmRelation[], segments: Segment[]): Restriction[] {
  const byWay = new Map<number, Segment[]>();
  for (const s of segments) {
    const l = byWay.get(s.wayId) ?? [];
    l.push(s);
    byWay.set(s.wayId, l);
  }
  const out: Restriction[] = [];
  for (const r of relations.sort((a, b) => a.id - b.id)) {
    const kind = r.tags?.restriction ?? r.tags?.['restriction:motorcar'];
    if (!kind || !/^(no|only)_/.test(kind)) continue;
    if (r.tags?.except?.split(';').includes('motorcar')) continue;
    const from = r.members.find((m) => m.role === 'from' && m.type === 'way');
    const via = r.members.find((m) => m.role === 'via' && m.type === 'node');
    const to = r.members.find((m) => m.role === 'to' && m.type === 'way');
    if (!from || !via || !to) continue; // via como way: ignorado no MVP
    const v = vid(via.ref);
    const touches = (s: Segment) => s.from === v || s.to === v;
    const fs = byWay.get(from.ref)?.find(touches);
    const ts = byWay.get(to.ref)?.find(touches);
    if (!fs || !ts) continue;
    out.push({ id: `r${r.id}`, kind, fromSegment: fs.id, via: v, toSegment: ts.id });
  }
  return out;
}

export function assertInvariants(net: RoadNetwork): string[] {
  const errors: string[] = [];
  const vs = new Set(net.vertices.map((v) => v.id));
  const ids = new Set<string>();
  for (const s of net.segments) {
    if (ids.has(s.id)) errors.push(`segmento duplicado ${s.id}`);
    ids.add(s.id);
    if (s.geometry.length < 2) errors.push(`${s.id} sem geometria`);
    if (!(s.lengthM > 0)) errors.push(`${s.id} comprimento 0`);
    if (!vs.has(s.from) || !vs.has(s.to)) errors.push(`${s.id} aponta para vertice inexistente`);
    if (!s.access.forward && !s.access.backward) errors.push(`${s.id} sem sentido trafegavel`);
  }
  for (const r of net.restrictions) {
    if (!ids.has(r.fromSegment) || !ids.has(r.toSegment)) errors.push(`${r.id} aponta para segmento inexistente`);
  }
  return errors;
}
