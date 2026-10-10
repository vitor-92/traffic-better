import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

process.env.TB_DATA_DIR = mkdtempSync(join(tmpdir(), 'tb-worker-'));
const core = await import('@tb/core');
const { loadProfiles, dataDir } = await import('@tb/db');
const { buildSumoNet } = await import('../src/sumo/network');
const { runSumo, assignDrivers } = await import('../src/sumo/simulate');

// grade 5x5 com ~150 m entre cruzamentos, semaforo no centro, uma via de mao unica
const N = 5;
const STEP = 0.0014;
const id = (r: number, c: number) => r * N + c + 1;
const pos = (n: number) => ({ lon: -46.84 + ((n - 1) % N) * STEP, lat: -23.0 - Math.floor((n - 1) / N) * STEP });
const elements: any[] = [];
let wid = 1;
for (let r = 0; r < N; r++) {
  const nodes = Array.from({ length: N }, (_, c) => id(r, c));
  elements.push({ type: 'way', id: wid++, nodes, geometry: nodes.map(pos), tags: { highway: r === 2 ? 'secondary' : 'residential', ...(r === 1 ? { oneway: 'yes' } : {}) } });
}
for (let c = 0; c < N; c++) {
  const nodes = Array.from({ length: N }, (_, r) => id(r, c));
  elements.push({ type: 'way', id: wid++, nodes, geometry: nodes.map(pos), tags: { highway: c === 2 ? 'secondary' : 'residential' } });
}
elements.push({ type: 'node', id: id(2, 2), ...pos(id(2, 2)), tags: { highway: 'traffic_signals' } });
const net = core.buildNetwork({ elements }, { center: [pos(id(2, 2)).lon, pos(id(2, 2)).lat], radiusM: 2000 });
const profiles = loadProfiles();
const mix = core.defaultMix(profiles);
const spec = { backgroundScale: 1, zones: [], flows: [], durationMinutes: 15, warmupMinutes: 2 };

describe('assignDrivers', () => {
  it('deterministico e proporcional ao mix', () => {
    const trips = Array.from({ length: 4000 }, (_, i) => ({ id: `t${i}`, fromSegment: 'a', toSegment: 'b', departS: i, source: 'bg' }));
    const a = assignDrivers(trips, profiles, mix, 7);
    expect(assignDrivers(trips, profiles, mix, 7)).toEqual(a);
    const share = (p: string) => (a.filter((d) => d.profile.id === p).length / a.length) * 100;
    expect(share('normal')).toBeGreaterThan(30);
    expect(share('normal')).toBeLessThan(40);
    expect(a.every((d) => d.speedFactor >= 0.5 && d.speedFactor <= 1.6)).toBe(true);
  });
});

describe('SUMO', () => {
  it('conserva viagens e e reproduzivel com a mesma seed', async () => {
    const sumoNet = await buildSumoNet(net, 'grid-test', {});
    const trips = core.generateTrips(net, spec, { seed: 3, backgroundVph: 600 });
    const go = (dir: string) =>
      runSumo({ net, sumoNet, overrides: {}, trips, profiles, mix, seed: 3, meso: false, durationMinutes: 15, warmupMinutes: 2, workDir: join(dataDir, dir) });
    const a = await go('a');
    const b = await go('b');
    expect(a.metrics.created).toBeGreaterThan(50);
    expect(a.metrics.completed + a.metrics.notCompleted).toBe(a.metrics.created);
    expect(a.metrics.teleports).toBe(0); // rede conexa e perfis com reacao <= headway: ninguem fica preso
    expect(b.metrics).toEqual(a.metrics);
  }, 120_000);

  it('aplica override: via fechada some da rede SUMO', async () => {
    const seg = net.segments.find((s) => s.highway === 'residential' && s.access.forward && s.access.backward)!;
    const closed = await buildSumoNet(net, 'grid-test', { [seg.id]: 'closed' });
    expect(closed.toSumo.has(`${seg.id}:f`)).toBe(false);
    const flipped = await buildSumoNet(net, 'grid-test', { [seg.id]: 'backward' });
    expect(flipped.toSumo.has(`${seg.id}:b`)).toBe(true);
    expect(flipped.toSumo.has(`${seg.id}:f`)).toBe(false);
  }, 120_000);
});
