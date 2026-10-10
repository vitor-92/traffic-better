/**
 * Recalibra o volume de fundo de regioes ja importadas (ex.: depois de mudar o motor ou o alvo).
 * Uso: pnpm --filter @tb/worker recalibrate <regionId> [regionId...]
 */
import type { RealTraffic, RoadNetwork } from '@tb/core';
import { regions, storage } from '@tb/db';
import { calibrate } from './jobs/import';
import { DEFAULT_TARGET_RATIO } from './real-traffic';

for (const id of process.argv.slice(2)) {
  const r = regions.get(id);
  if (!r?.networkHash) {
    console.error(`${id}: regiao inexistente ou nao importada`);
    continue;
  }
  const t0 = Date.now();
  const net = storage.getJson<RoadNetwork>(`networks/${r.networkHash}.json.gz`);
  const real = (r.realTraffic as RealTraffic | null) ?? { source: 'default-target', targetSpeedRatio: DEFAULT_TARGET_RATIO, samples: [] };
  const cal = await calibrate(net, r.networkHash, real.targetSpeedRatio);
  storage.putJson(`free-speed/${r.networkHash}.json.gz`, cal.freeSpeedKmh);
  regions.markReady(r.id, r.networkHash, r.stats, cal.vph, {
    ...real,
    calibration: { simulatedSpeedRatio: cal.ratio, iterations: cal.iterations },
  });
  console.log(JSON.stringify({ region: r.id, name: r.name, before: r.backgroundVph, after: cal.vph, ratio: cal.ratio, target: real.targetSpeedRatio, iterations: cal.iterations, s: Math.round((Date.now() - t0) / 1000) }));
}
