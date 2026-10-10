import { cpus } from 'node:os';
import { join } from 'node:path';
import {
  assertInvariants,
  buildNetwork,
  defaultMix,
  generateTrips,
  initialBackgroundVph,
  LIMITS,
  planImport,
  type DemandSpec,
  type OverpassJson,
  type RoadNetwork,
} from '@tb/core';
import { dataDir, loadProfiles, regions, sha256, storage } from '@tb/db';
import { JobError, type Progress } from '../errors';
import { fetchArea, overpassAvailable } from '../overpass';
import { fetchAreaFromPbf } from '../pbf';
import { measureRealTraffic } from '../real-traffic';
import { buildSumoNet } from '../sumo/network';
import { runSumo } from '../sumo/simulate';

const CAL_DURATION_MIN = LIMITS.durationMinutes; // mesma janela da simulacao: razao comparavel
const CAL_WARMUP_MIN = LIMITS.warmupMinutes;
// rodadas de calibracao simultaneas (cada SUMO usa 1 nucleo)
const CAL_PARALLEL = Math.max(2, Math.min(7, cpus().length - 2));
const MIN_COMPLETION = 0.97;
const MAX_TELEPORT = 0.01;
// micro ate ~3 km de raio; acima disso (10 km = ~7.500 arestas em Itatiba) meso, ~uma ordem de grandeza mais rapido
export const MESO_EDGE_THRESHOLD = 4_000;

export async function runImport(input: { regionId: string }, progress: Progress): Promise<string> {
  const region = regions.get(input.regionId);
  if (!region) throw new JobError('NOT_FOUND', `regiao ${input.regionId}`);
  const center: [number, number] = [region.centerLon, region.centerLat];

  // 1. OSM por tiles com cache
  const plan = planImport(region.centerLat, region.centerLon, region.radiusM);
  // fonte: Overpass (rapida, por blocos) ou extrato Geofabrik local (ADR 0008) se a Overpass estiver fora
  const source = process.env.TB_OSM_SOURCE ?? 'auto';
  const fromPbf = () =>
    fetchAreaFromPbf(region.centerLat, region.centerLon, region.radiusM, (d, t, l) => progress(d, t, l));
  let osm: OverpassJson;
  if (source === 'pbf' || (source === 'auto' && !(await overpassAvailable()))) osm = await fromPbf();
  else {
    try {
      osm = await fetchArea(plan, (d, t, l) => progress(d, t + 3, l));
    } catch (e) {
      if (source !== 'auto' || !(e instanceof JobError && e.code === 'OVERPASS_UNAVAILABLE')) throw e;
      osm = await fromPbf();
    }
  }

  // 2. grafo montado uma vez sobre o merge
  const net = buildNetwork(osm, { center, radiusM: region.radiusM });
  if (!net.segments.length) throw new JobError('EMPTY_NETWORK', 'nenhuma via para carros na area');
  const errs = assertInvariants(net);
  if (errs.length) throw new Error(`invariantes do grafo: ${errs.slice(0, 5).join('; ')}`);
  const networkHash = sha256(JSON.stringify(net));
  storage.putJson(`networks/${networkHash}.json.gz`, net);

  // 3. trafego real (TomTom opcional) e calibracao do volume de fundo
  progress(plan.length + 1, plan.length + 3, 'medindo trafego real');
  const real = await measureRealTraffic(net);
  progress(plan.length + 2, plan.length + 3, 'calibrando volume de veiculos');
  const cal = await calibrate(net, networkHash, real.targetSpeedRatio);
  storage.putJson(`free-speed/${networkHash}.json.gz`, cal.freeSpeedKmh);

  const km = net.segments.reduce((a, s) => a + s.lengthM, 0) / 1000;
  regions.markReady(
    region.id,
    networkHash,
    {
      vertices: net.vertices.length,
      segments: net.segments.length,
      km: Math.round(km * 10) / 10,
      restrictions: net.restrictions.length,
      osmSnapshot: net.osmSnapshot,
    },
    cal.vph,
    { ...real, calibration: { simulatedSpeedRatio: cal.ratio, iterations: cal.iterations } },
  );
  return region.id;
}

/**
 * Ajusta o volume de fundo (veic/h) ate a razao velocidade/livre simulada bater com o alvo.
 * "Livre" = velocidades da propria simulacao com rede quase vazia (analogo ao freeFlowSpeed da TomTom).
 */
export async function calibrate(net: RoadNetwork, networkHash: string, target: number) {
  const profiles = loadProfiles();
  const mix = defaultMix(profiles);
  const sumoNet = await buildSumoNet(net, networkHash, {});
  const meso = sumoNet.edges.length > MESO_EDGE_THRESHOLD;
  const spec = (scale: number): DemandSpec => ({
    backgroundScale: scale,
    zones: [],
    flows: [],
    durationMinutes: CAL_DURATION_MIN,
    warmupMinutes: CAL_WARMUP_MIN,
  });
  const v0 = initialBackgroundVph(net);
  const simAt = async (vph: number, freeSpeedKmh?: Record<string, number>, tag = 'cal') =>
    runSumo({
      net, sumoNet, overrides: {}, profiles, mix, seed: 1, meso, freeSpeedKmh,
      trips: generateTrips(net, spec(1), { seed: 1, backgroundVph: vph }),
      durationMinutes: CAL_DURATION_MIN, warmupMinutes: CAL_WARMUP_MIN,
      workDir: join(dataDir, 'work', 'calibration', networkHash.slice(0, 16), `${tag}-${vph}`),
    });

  // rede quase vazia: velocidade livre por aresta
  const empty = await simAt(Math.max(30, Math.round(v0 * 0.05)), undefined, 'free');
  const freeSpeedKmh = Object.fromEntries(Object.entries(empty.edgeStats).map(([k, v]) => [k, v.speedKmh]));

  // Alvo comparado com a razao por trecho de via principal (mesma definicao da TomTom).
  // Volume que trava a rede (<97% concluidas ou >1% teleportes) conta como pesado demais e nunca e escolhido:
  // em 10 km no modo meso a busca antiga parava a beira do colapso (9% dos carros presos no fim).
  // As rodadas sao independentes: avalia varios volumes em paralelo (2 rodadas em vez de ~7 sequenciais).
  let best = { vph: 0, ratio: 1, err: Infinity };
  let iterations = 0;
  let lightest = Infinity;
  type Probe = { vph: number; ratio: number; gridlock: boolean };
  const probe = async (vph: number): Promise<Probe> => {
    const m = (await simAt(vph, freeSpeedKmh)).metrics;
    iterations++;
    lightest = Math.min(lightest, vph);
    const gridlock = m.created > 0 && (m.completed / m.created < MIN_COMPLETION || m.teleports / m.created > MAX_TELEPORT);
    if (!gridlock) {
      const err = Math.abs(m.mainRoadSpeedRatio - target);
      if (err < best.err) best = { vph, ratio: m.mainRoadSpeedRatio, err };
    }
    return { vph, ratio: m.mainRoadSpeedRatio, gridlock };
  };
  const heavy = (p: Probe) => p.gridlock || p.ratio <= target;
  const round = async (vols: number[]) => {
    const out: Probe[] = [];
    let next = 0;
    await Promise.all(
      Array.from({ length: Math.min(CAL_PARALLEL, vols.length) }, async () => {
        while (next < vols.length) out.push(await probe(vols[next++]));
      }),
    );
    return out.sort((x, y) => x.vph - y.vph);
  };

  // rodada 1: grade larga em torno da estimativa por faixa-km
  const r1 = await round([0.5, 1, 1.5, 2, 3, 4, 6].map((k) => Math.round(v0 * k)));
  const light = r1.filter((p) => !heavy(p)).at(-1);
  const firstHeavy = r1.find(heavy);
  // rodada 2: refina entre o ultimo volume leve e o primeiro pesado (ou abaixo da grade, se tudo ja e pesado)
  const lo = light?.vph ?? Math.round(v0 / 4);
  const hi = firstHeavy?.vph ?? Math.round(v0 * 8);
  if (best.err >= 0.02 && hi > lo * 1.05) {
    const steps = CAL_PARALLEL;
    await round(Array.from({ length: steps }, (_, i) => Math.round(lo * (hi / lo) ** ((i + 1) / (steps + 1)))));
  }
  // nenhum volume sem travamento: usa metade do mais leve testado
  if (!best.vph) best = { vph: Math.max(30, Math.round(lightest / 2)), ratio: NaN, err: Infinity };
  return { vph: best.vph, ratio: best.ratio, iterations, freeSpeedKmh };
}
