/**
 * Teste ponta a ponta sem o web: importa uma area real, cria proposta e simula.
 * Uso: pnpm --filter @tb/worker smoke [lat] [lon] [raioM]
 */
import { OFFICIAL_SEEDS, validateProposal, type RoadNetwork } from '@tb/core';
import { proposals, regions, simulations, storage } from '@tb/db';
import { runImport } from './jobs/import';
import { runSimulate } from './jobs/simulate';

const [lat, lon, radius] = [Number(process.argv[2] ?? -23.0058), Number(process.argv[3] ?? -46.8389), Number(process.argv[4] ?? 1000)];
const t0 = Date.now();
const log = (m: string) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${m}`);
const progress = (d: number, t: number, l: string) => log(`  ${l} ${d}/${t}`);

const region = regions.create({ name: `smoke ${lat},${lon}`, center: [lon, lat], radiusM: radius });
log(`regiao ${region.id}`);
await runImport({ regionId: region.id }, progress);
const r = regions.get(region.id)!;
log(`import ok: ${JSON.stringify(r.stats)} vph=${r.backgroundVph} real=${JSON.stringify((r.realTraffic as any)?.calibration)}`);

const net = storage.getJson<RoadNetwork>(`networks/${r.networkHash}.json.gz`);
// proposta: inverte a primeira via de mao unica com nome, se nao isolar nada
let overrides: Record<string, 'forward' | 'backward'> = {};
for (const s of net.segments) {
  if (s.access.forward === s.access.backward || !s.name) continue;
  const o = { [s.id]: s.access.forward ? ('backward' as const) : ('forward' as const) };
  if (!validateProposal(net, o).warnings.some((w) => w.severity === 'error')) {
    overrides = o;
    log(`proposta: inverter ${s.name} (${s.id})`);
    break;
  }
}
const p = proposals.create({ regionId: r.id, name: 'smoke', author: 'smoke', overrides });
const sim = simulations.create({
  regionId: r.id,
  proposalId: p.id,
  request: { regionId: r.id, proposalName: 'smoke', author: 'smoke', overrides, demand: { backgroundScale: 1, zones: [], flows: [] }, seeds: OFFICIAL_SEEDS },
});
await runSimulate({ simulationId: sim.id }, progress);
const done = simulations.get(sim.id)!;
const out = storage.getJson<any>(done.outcomeKey!);
log(`score ${out.score.score} IC [${out.score.ciLow}; ${out.score.ciHigh}] oficial=${out.scenario.official}`);
log(`base seed1: ${JSON.stringify(out.base[0])}`);
log(`prop seed1: ${JSON.stringify(out.prop[0])}`);
log(`real: ${JSON.stringify({ ...out.realComparison, samples: out.realComparison?.samples.length })}`);
log(`ranking: ${JSON.stringify(simulations.ranking(r.id))}`);
