import { describe, expect, it } from 'vitest';
import {
  assertInvariants,
  buildNetwork,
  edgesOf,
  effectiveEdges,
  generateTrips,
  makeEdgeResolver,
  mergeOverpass,
  normalizeOverrides,
  validateProposal,
  type OsmElement,
  type OverpassJson,
} from '../src';

// Grade sintetica perto de Itatiba. Nos 1..9 em grade 3x3, ~100 m de espacamento.
//   1 - 2 - 3
//   |   |   |
//   4 - 5 - 6
//   |   |   |
//   7 - 8 - 9
const LON0 = -46.84;
const LAT0 = -23.0;
const STEP = 0.001;
const pos = (n: number) => ({ lon: LON0 + ((n - 1) % 3) * STEP, lat: LAT0 - Math.floor((n - 1) / 3) * STEP });
const way = (id: number, nodes: number[], tags: Record<string, string>): OsmElement => ({
  type: 'way',
  id,
  nodes,
  geometry: nodes.map(pos),
  tags: { highway: 'residential', ...tags },
});

function grid(extra: OsmElement[] = []): OverpassJson {
  return {
    osm3s: { timestamp_osm_base: '2026-10-01T00:00:00Z' },
    elements: [
      way(100, [1, 2, 3], { name: 'Rua A' }), // atravessa o cruzamento 2
      way(101, [4, 5, 6], { name: 'Rua B', oneway: '-1' }),
      way(102, [7, 8, 9], { name: 'Rua C' }),
      way(103, [1, 4, 7], { name: 'Rua D' }),
      way(104, [2, 5, 8], { name: 'Rua E' }),
      way(105, [3, 6, 9], { name: 'Rua F' }),
      { type: 'node', id: 5, ...pos(5), tags: { highway: 'traffic_signals' } },
      ...extra,
    ],
  };
}
const opts = { center: [LON0 + STEP, LAT0 - STEP] as [number, number], radiusM: 5000 };

describe('buildNetwork', () => {
  const net = buildNetwork(grid(), opts);

  it('respeita invariantes', () => {
    expect(assertInvariants(net)).toEqual([]);
  });

  it('corta way em segmentos entre cruzamentos', () => {
    const a = net.segments.filter((s) => s.wayId === 100).map((s) => s.id);
    expect(a).toEqual(['seg:100:1:2', 'seg:100:2:3']);
    expect(net.segments).toHaveLength(12);
  });

  it('oneway=-1 gera aresta :b com geometria invertida', () => {
    const s = net.segments.find((x) => x.id === 'seg:101:4:5')!;
    const e = edgesOf(s);
    expect(e.map((x) => x.id)).toEqual(['seg:101:4:5:b']);
    expect(e[0].from).toBe('n5');
    expect(e[0].geometry[0]).toEqual(s.geometry[s.geometry.length - 1]);
  });

  it('marca semaforo no vertice', () => {
    expect(net.vertices.find((v) => v.id === 'n5')!.control).toBe('traffic_signals');
  });

  it('merge de tiles com a mesma way nao duplica', () => {
    const merged = mergeOverpass([grid(), grid()]);
    expect(buildNetwork(merged, opts).segments).toHaveLength(12);
  });

  it('rotatoria fechada vira ciclo dirigido sem laco', () => {
    const ring = [1, 2, 5, 4, 1];
    const n = buildNetwork(grid([way(200, ring, { junction: 'roundabout', highway: 'tertiary' })]), opts);
    expect(assertInvariants(n)).toEqual([]);
    const segs = n.segments.filter((s) => s.wayId === 200);
    expect(segs.every((s) => s.access.forward && !s.access.backward)).toBe(true);
    expect(segs.every((s) => s.from !== s.to)).toBe(true);
  });

  it('importa restricao de conversao', () => {
    const rel: OsmElement = {
      type: 'relation',
      id: 9,
      members: [
        { type: 'way', ref: 103, role: 'from' },
        { type: 'node', ref: 4, role: 'via' },
        { type: 'way', ref: 101, role: 'to' },
      ],
      tags: { type: 'restriction', restriction: 'no_left_turn' },
    };
    const n = buildNetwork(grid([rel]), opts);
    expect(n.restrictions).toEqual([
      { id: 'r9', kind: 'no_left_turn', fromSegment: 'seg:103:1:4', via: 'n4', toSegment: 'seg:101:4:5' },
    ]);
  });
});

describe('overrides e validacao', () => {
  const net = buildNetwork(grid(), opts);

  it('remove override igual ao original e detecta orfao', () => {
    const r = normalizeOverrides(net, { 'seg:100:1:2': 'both', 'seg:999:1:2': 'closed', 'seg:102:7:8': 'forward' });
    expect(r.overrides).toEqual({ 'seg:102:7:8': 'forward' });
    expect(r.orphans).toEqual(['seg:999:1:2']);
  });

  it('rede original sem erros', () => {
    expect(validateProposal(net, {}).warnings).toEqual([]);
  });

  it('fechar as duas saidas de um canto gera erro de acessibilidade', () => {
    const v = validateProposal(net, { 'seg:100:1:2': 'closed', 'seg:103:1:4': 'closed' });
    expect(v.warnings.some((w) => w.severity === 'error')).toBe(true);
    expect(v.inaccessibleFraction).toBeGreaterThan(0);
  });

  it('mao unica entrando num canto sem saida gera no-exit', () => {
    const v = validateProposal(net, { 'seg:100:1:2': 'backward', 'seg:103:1:4': 'forward' });
    // 2->1 e 1->4: o canto 1 continua com entrada e saida
    expect(v.warnings.filter((w) => w.severity === 'error')).toEqual([]);
    const v2 = validateProposal(net, { 'seg:100:1:2': 'backward', 'seg:103:1:4': 'backward' });
    expect(v2.warnings.map((w) => w.code)).toContain('no-exit');
  });
});

describe('demanda', () => {
  const net = buildNetwork(grid(), opts);
  const spec = { backgroundScale: 1, zones: [], flows: [], durationMinutes: 30, warmupMinutes: 5 };

  it('mesma seed gera as mesmas viagens', () => {
    const a = generateTrips(net, spec, { seed: 1, backgroundVph: 400 });
    const b = generateTrips(net, spec, { seed: 1, backgroundVph: 400 });
    expect(a.length).toBeGreaterThan(0);
    expect(a).toEqual(b);
    expect(generateTrips(net, spec, { seed: 2, backgroundVph: 400 })).not.toEqual(a);
  });

  it('beco sem saida de mao unica nunca vira origem ou destino', () => {
    // way 300: 9 -> 10, mao unica, termina no nada
    const sink: OsmElement = {
      type: 'way', id: 300, nodes: [9, 10],
      geometry: [pos(9), { lon: pos(9).lon + STEP, lat: pos(9).lat }],
      tags: { highway: 'residential', oneway: 'yes' },
    };
    const n2 = buildNetwork(grid([sink]), opts);
    const resolve = makeEdgeResolver(n2, {});
    const e = resolve('seg:300:9:10')!;
    expect(e).toBeDefined();
    expect(e.startsWith('seg:300:')).toBe(false);
  });

  it('viagem de segmento fechado resolve para aresta aberta proxima', () => {
    const resolve = makeEdgeResolver(net, { 'seg:100:1:2': 'closed' });
    const e = resolve('seg:100:1:2')!;
    expect(e).toBeDefined();
    expect(effectiveEdges(net, { 'seg:100:1:2': 'closed' }).some((x) => x.id === e)).toBe(true);
  });
});
