import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { assertInvariants, buildNetwork, validateProposal, type OverpassJson } from '@tb/core';

// Fixture congelada: OSM real do centro de Itatiba (raio 1 km). Atualizar so de proposito (ver fixtures/itatiba-centro/README.md).
const osm = JSON.parse(
  gunzipSync(readFileSync(join(__dirname, '..', '..', '..', 'fixtures', 'itatiba-centro', 'overpass.json.gz'))).toString('utf8'),
) as OverpassJson;
const net = buildNetwork(osm, { center: [-46.8389, -23.0058], radiusM: 1000 });

describe('golden: grafo de Itatiba centro', () => {
  it('invariantes', () => {
    expect(assertInvariants(net)).toEqual([]);
    expect(validateProposal(net, {}).warnings).toEqual([]);
  });

  it('contagens estaveis', () => {
    const km = Math.round(net.segments.reduce((a, s) => a + s.lengthM, 0) / 100) / 10;
    expect({ vertices: net.vertices.length, segments: net.segments.length, restrictions: net.restrictions.length, km }).toMatchSnapshot();
  });

  it('rotatorias sao mao unica no sentido da way', () => {
    const rb = net.segments.filter((s) => s.junction === 'roundabout');
    expect(rb.length).toBeGreaterThan(0);
    expect(rb.every((s) => s.access.forward && !s.access.backward)).toBe(true);
  });

  it('semaforos viram vertices de controle', () => {
    expect(net.vertices.filter((v) => v.control === 'traffic_signals').length).toBeGreaterThan(0);
  });

  it('assinatura de sentidos, velocidades e faixas (muda so de proposito)', () => {
    const sig = createHash('sha256')
      .update(JSON.stringify(net.segments.map((s) => [s.id, s.access.forward, s.access.backward, s.maxspeedKmh.forward, s.lanes.forward])))
      .digest('hex')
      .slice(0, 16);
    expect(sig).toMatchSnapshot();
  });
});
