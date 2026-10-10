import { hostname } from 'node:os';
import { jobs, regions, simulations, type JobRow } from '@tb/db';
import type { JobKind } from '@tb/core';
import { JobError } from './errors';
import { runImport } from './jobs/import';
import { runSimulate } from './jobs/simulate';

const WORKER_ID = `${hostname()}-${process.pid}`;
const POLL_MS = 1000;
const busy: Record<JobKind, boolean> = { import: false, simulate: false };

function log(msg: string, extra: Record<string, unknown> = {}) {
  console.log(JSON.stringify({ t: new Date().toISOString(), worker: WORKER_ID, msg, ...extra }));
}

async function handle(job: JobRow) {
  const started = Date.now();
  let last = { done: 0, total: 0, label: 'iniciando' };
  const progress = (done: number, total: number, label: string) => {
    last = { done, total, label };
    if (!jobs.progress(job.id, WORKER_ID, done, total, label)) log('lease perdido', { job: job.id });
  };
  // heartbeat: etapas longas (calibracao, Overpass) nao podem deixar o lease expirar
  const beat = setInterval(() => jobs.progress(job.id, WORKER_ID, last.done, last.total, last.label), 30_000);
  log('job iniciado', { job: job.id, kind: job.kind, attempt: job.attempts });
  try {
    const ref =
      job.kind === 'import'
        ? await runImport(job.input as { regionId: string }, progress)
        : await runSimulate(job.input as { simulationId: string }, progress);
    jobs.succeed(job.id, WORKER_ID, ref);
    log('job concluido', { job: job.id, kind: job.kind, ms: Date.now() - started });
  } catch (e) {
    // erro inesperado no import (rede, disco) e recuperavel: o cache de blocos preserva o progresso
    const err = e instanceof JobError ? e : new JobError(job.kind === 'import' ? 'IMPORT_FAILED' : 'SIMULATION_FAILED', (e as Error).message, job.kind === 'import');
    const code = err.code;
    const final = jobs.fail(job.id, WORKER_ID, code, err.message, err.retry);
    log('job falhou', { job: job.id, kind: job.kind, code, error: err.message, final, ms: Date.now() - started });
    if (final) {
      const input = job.input as { regionId?: string; simulationId?: string };
      if (input.regionId) regions.markFailed(input.regionId);
      if (input.simulationId) simulations.setStatus(input.simulationId, 'failed');
    }
  } finally {
    clearInterval(beat);
  }
}

async function loop() {
  log('worker iniciado');
  for (;;) {
    // um import e uma simulacao em paralelo (simulacao ja paraleliza as seeds)
    for (const kind of ['import', 'simulate'] as JobKind[]) {
      if (busy[kind]) continue;
      const job = jobs.claim(WORKER_ID, [kind]);
      if (!job) continue;
      busy[kind] = true;
      handle(job).finally(() => (busy[kind] = false));
    }
    await new Promise((r) => setTimeout(r, POLL_MS));
  }
}

loop().catch((e) => {
  log('worker caiu', { error: String(e) });
  process.exit(1);
});
