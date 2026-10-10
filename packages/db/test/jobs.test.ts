import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

process.env.TB_DATA_DIR = mkdtempSync(join(tmpdir(), 'tb-db-'));
const { jobs, regions, proposals, simulations, storage, transaction } = await import('../src');

describe('fila de jobs', () => {
  it('claim, progresso e sucesso', () => {
    const j = jobs.enqueue('import', { a: 1 });
    const c = jobs.claim('w1', ['import'])!;
    expect(c.id).toBe(j.id);
    expect(jobs.claim('w2', ['import'])).toBeUndefined(); // ja tem lease
    expect(jobs.progress(j.id, 'w1', 2, 5, 'blocos')).toBe(true);
    expect(jobs.progress(j.id, 'w2', 3, 5, 'blocos')).toBe(false); // nao e dono
    jobs.succeed(j.id, 'w1', 'r1');
    expect(jobs.get(j.id)).toMatchObject({ status: 'succeeded', resultRef: 'r1', progressDone: 5 });
  });

  it('falha recuperavel volta para a fila com espera, ate maxAttempts', () => {
    const j = jobs.enqueue('simulate', {});
    expect(jobs.claim('w', ['simulate'])!.id).toBe(j.id);
    expect(jobs.fail(j.id, 'w', 'X', 'erro', true)).toBe(false);
    expect(jobs.get(j.id)!.status).toBe('queued');
    expect(jobs.claim('w', ['simulate'])).toBeUndefined(); // ainda esperando o backoff
    const realNow = Date.now;
    Date.now = () => realNow() + 10 * 60_000;
    try {
      expect(jobs.claim('w', ['simulate'])!.id).toBe(j.id);
      expect(jobs.fail(j.id, 'w', 'X', 'erro', true)).toBe(true); // simulate: maxAttempts 2
    } finally {
      Date.now = realNow;
    }
    expect(jobs.get(j.id)!.status).toBe('failed');
  });
});

describe('ranking', () => {
  it('lista oficiais por score e deduplica proposta igual', () => {
    const r = regions.create({ name: 'T', center: [-46.8, -23], radiusM: 1000 });
    const p1 = proposals.create({ regionId: r.id, name: 'A', author: 'x', overrides: { 'seg:1:1:2': 'forward' } });
    const p2 = proposals.create({ regionId: r.id, name: 'B', author: 'y', overrides: { 'seg:1:1:2': 'forward' } });
    const p3 = proposals.create({ regionId: r.id, name: 'C', author: 'z', overrides: { 'seg:1:1:2': 'closed' } });
    for (const [p, score] of [[p1, 5], [p2, 4], [p3, 7]] as const) {
      const s = simulations.create({ regionId: r.id, proposalId: p.id, request: {} });
      simulations.complete(s.id, { official: true, score, ciLow: score - 1, ciHigh: score + 1, significant: true, scoreVersion: 1, engineVersion: 'sumo', outcomeKey: 'k' });
    }
    const v = { scoreVersion: 1, engineVersion: 'sumo' };
    // A e B tem os mesmos overrides: vale a rodada mais recente (B, score 4), nao a melhor
    expect(simulations.ranking(r.id, v).map((x) => [x.name, x.score])).toEqual([['C', 7], ['B', 4]]);
    // outra versao de motor: ranking separado
    expect(simulations.ranking(r.id, { scoreVersion: 1, engineVersion: 'outro' })).toEqual([]);
  });
});

describe('storage', () => {
  it('json gzip ida e volta', () => {
    storage.putJson('t/a.json.gz', { x: [1, 2] });
    expect(storage.getJson('t/a.json.gz')).toEqual({ x: [1, 2] });
  });
});

describe('transaction', () => {
  it('desfaz tudo se uma escrita falhar', () => {
    const before = regions.list().length;
    expect(() =>
      transaction(() => {
        regions.create({ name: 'tx', center: [-46.8, -23], radiusM: 500 });
        throw new Error('falha no meio');
      }),
    ).toThrow('falha no meio');
    expect(regions.list().length).toBe(before);
    const r = transaction(() => regions.create({ name: 'tx ok', center: [-46.8, -23], radiusM: 500 }));
    expect(regions.get(r.id)?.name).toBe('tx ok');
  });
});
