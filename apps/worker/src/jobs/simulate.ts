import { rmSync } from 'node:fs';
import { join } from 'node:path';
import {
  computeScore,
  defaultMix,
  ENGINE_VERSION,
  isOfficialRequest,
  generateTrips,
  LIMITS,
  normalizeOverrides,
  SimulationRequest,
  validateMix,
  validateProposal,
  zonesWithoutRoads,
  type DemandSpec,
  type EdgeOverrides,
  type EdgeStat,
  type RealTraffic,
  type RoadNetwork,
  type RunMetrics,
  type SimulationOutcome,
} from '@tb/core';
import { dataDir, loadProfiles, proposals, regions, sha256, simulations, storage } from '@tb/db';
import { JobError, type Progress } from '../errors';
import { buildSumoNet } from '../sumo/network';
import { runSumo, type RunOutput } from '../sumo/simulate';
import { MESO_EDGE_THRESHOLD } from './import';

const PARALLEL_RUNS = 4;

export async function runSimulate(input: { simulationId: string }, progress: Progress): Promise<string> {
  const sim = simulations.get(input.simulationId);
  if (!sim) throw new JobError('NOT_FOUND', `simulacao ${input.simulationId}`);
  simulations.setStatus(sim.id, 'running');
  const req = SimulationRequest.parse(sim.request);
  const region = regions.get(sim.regionId);
  const proposal = proposals.get(sim.proposalId);
  if (!region || !proposal) throw new JobError('NOT_FOUND', 'regiao ou proposta');
  if (region.status !== 'ready' || !region.networkHash || !region.backgroundVph)
    throw new JobError('REGION_NOT_READY', 'regiao nao pronta');

  const net = storage.getJson<RoadNetwork>(`networks/${region.networkHash}.json.gz`);
  const freeKey = `free-speed/${region.networkHash}.json.gz`;
  const freeSpeedKmh = storage.has(freeKey) ? storage.getJson<Record<string, number>>(freeKey) : undefined;
  const profiles = loadProfiles();
  const mixDefault = defaultMix(profiles);
  const mix = req.profileMix ?? mixDefault;
  const mixErr = validateMix(mix, profiles);
  if (mixErr) throw new JobError('INVALID_PROFILE_MIX', mixErr);

  // revalida no worker: nunca confia no web
  const { overrides } = normalizeOverrides(net, proposal.overrides as EdgeOverrides);
  const validation = validateProposal(net, overrides);
  if (validation.warnings.some((w) => w.severity === 'error'))
    throw new JobError('PROPOSAL_DISCONNECTED', 'proposta isola trechos da rede');

  const spec: DemandSpec = {
    backgroundScale: req.demand.backgroundScale,
    zones: req.demand.zones,
    flows: req.demand.flows,
    durationMinutes: LIMITS.durationMinutes,
    warmupMinutes: LIMITS.warmupMinutes,
  };
  const emptyZones = zonesWithoutRoads(net, spec);
  if (emptyZones.length) throw new JobError('INVALID_INPUT', `zona sem ruas acessiveis: ${emptyZones.join(', ')}`);

  const seeds = Array.from({ length: req.seeds }, (_, i) => i + 1);
  const mixIsDefault = Object.keys(mixDefault).every((k) => Math.abs((mix[k] ?? 0) - mixDefault[k]) < 0.01);
  const official = isOfficialRequest(req, mixIsDefault);

  const total = seeds.length * 2 + 2;
  let done = 0;
  const tick = (label: string) => progress(++done, total, label);
  progress(0, total, 'gerando redes SUMO');

  const baseNet = await buildSumoNet(net, region.networkHash, {});
  tick('rede original pronta');
  const propNet = await buildSumoNet(net, region.networkHash, overrides);
  tick('rede da proposta pronta');
  const meso = baseNet.edges.length > MESO_EDGE_THRESHOLD;

  const tripsBySeed = new Map(seeds.map((s) => [s, generateTrips(net, spec, { seed: s, backgroundVph: region.backgroundVph! })]));
  const scenarioKey = sha256(
    // tudo que muda o resultado do original: rede, demanda, mix, conteudo dos perfis, volume, motor
    JSON.stringify({ h: region.networkHash, spec, mix, p: sha256(JSON.stringify(profiles)), vph: region.backgroundVph, e: ENGINE_VERSION, meso }),
  ).slice(0, 24);

  const runOne = async (kind: 'base' | 'prop', seed: number): Promise<RunOutput> => {
    // rodada do original e cacheada: mesma demanda, seed e motor = mesmo resultado
    const cacheKey = `runs/${scenarioKey}-${seed}.json.gz`;
    if (kind === 'base' && storage.has(cacheKey)) return storage.getJson<RunOutput>(cacheKey);
    const out = await runSumo({
      net,
      sumoNet: kind === 'base' ? baseNet : propNet,
      overrides: kind === 'base' ? {} : overrides,
      trips: tripsBySeed.get(seed)!,
      profiles,
      mix,
      seed,
      meso,
      freeSpeedKmh,
      durationMinutes: spec.durationMinutes,
      warmupMinutes: spec.warmupMinutes,
      workDir: join(dataDir, 'work', 'runs', sim.id, `${kind}-${seed}`),
    });
    if (kind === 'base') storage.putJson(cacheKey, out);
    return out;
  };

  const tasks = seeds.flatMap((s) => [['base', s], ['prop', s]] as const);
  const results = new Map<string, RunOutput>();
  let next = 0;
  await Promise.all(
    Array.from({ length: PARALLEL_RUNS }, async () => {
      while (next < tasks.length) {
        const [kind, seed] = tasks[next++];
        results.set(`${kind}-${seed}`, await runOne(kind, seed));
        tick(`rodadas SUMO (${kind === 'base' ? 'original' : 'proposta'}, seed ${seed})`);
      }
    }),
  );

  const base: RunMetrics[] = seeds.map((s) => results.get(`base-${s}`)!.metrics);
  const prop: RunMetrics[] = seeds.map((s) => results.get(`prop-${s}`)!.metrics);
  const score = computeScore(base, prop, {
    inaccessibleFraction: validation.inaccessibleFraction,
    changedSegments: validation.changedSegments,
  });
  const edgeStats = {
    base: averageEdgeStats(seeds.map((s) => results.get(`base-${s}`)!.edgeStats)),
    prop: averageEdgeStats(seeds.map((s) => results.get(`prop-${s}`)!.edgeStats)),
  };

  const outcome: SimulationOutcome = {
    engineVersion: ENGINE_VERSION,
    scenario: {
      official,
      seeds,
      trips: tripsBySeed.get(1)!.length,
      durationMinutes: spec.durationMinutes,
      warmupMinutes: spec.warmupMinutes,
      backgroundVph: Math.round(region.backgroundVph * spec.backgroundScale),
    },
    profileMix: mix,
    validation,
    base,
    prop,
    score,
    edgeStats,
    realComparison: compareWithReal(region.realTraffic as RealTraffic | null, base, edgeStats.base),
  };
  // arquivos brutos do SUMO nao sao mais necessarios: tudo que importa esta no outcome.
  // Rede da proposta e descartavel (a do original fica em cache, e reutilizada por todas as propostas).
  rmSync(join(dataDir, 'work', 'runs', sim.id), { recursive: true, force: true });
  if (Object.keys(overrides).length) rmSync(propNet.dir, { recursive: true, force: true });
  const outcomeKey = `outcomes/${sim.id}.json.gz`;
  storage.putJson(outcomeKey, outcome);
  simulations.complete(sim.id, {
    official,
    score: score.score,
    ciLow: score.ciLow,
    ciHigh: score.ciHigh,
    significant: score.significant,
    scoreVersion: score.scoreVersion,
    engineVersion: ENGINE_VERSION,
    outcomeKey,
  });
  return sim.id;
}

function averageEdgeStats(list: Record<string, EdgeStat>[]): Record<string, EdgeStat> {
  const acc = new Map<string, { s: number; f: number; w: number; n: number }>();
  for (const m of list)
    for (const [k, v] of Object.entries(m)) {
      const a = acc.get(k) ?? { s: 0, f: 0, w: 0, n: 0 };
      a.s += v.speedKmh; a.f += v.flow; a.w += v.waitingS; a.n++;
      acc.set(k, a);
    }
  return Object.fromEntries(
    [...acc].map(([k, a]) => [k, { speedKmh: Math.round((a.s / a.n) * 10) / 10, flow: Math.round(a.f / list.length), waitingS: Math.round(a.w / list.length) }]),
  );
}

function compareWithReal(real: (RealTraffic & { calibration?: { simulatedSpeedRatio: number } }) | null, base: RunMetrics[], stats: Record<string, EdgeStat>): SimulationOutcome['realComparison'] {
  if (!real) return undefined;
  const simRatio = base.reduce((a, m) => a + m.mainRoadSpeedRatio, 0) / Math.max(1, base.length);
  // so o mesmo sentido: comparar com o sentido oposto seria comparar vias diferentes
  const samples = real.samples.map((s) => ({ ...s, simKmh: stats[s.edgeId]?.speedKmh }));
  const withSim = samples.filter((s) => s.simKmh !== undefined && s.realKmh > 0);
  const mape = withSim.length ? (withSim.reduce((a, s) => a + Math.abs(s.simKmh! - s.realKmh) / s.realKmh, 0) / withSim.length) * 100 : undefined;
  return {
    source: real.source,
    measuredAt: real.measuredAt,
    targetSpeedRatio: real.targetSpeedRatio,
    simulatedSpeedRatio: Math.round(simRatio * 1000) / 1000,
    mapePct: mape === undefined ? undefined : Math.round(mape * 10) / 10,
    samples,
  };
}
