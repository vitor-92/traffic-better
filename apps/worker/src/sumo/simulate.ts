import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { XMLParser } from 'fast-xml-parser';
import {
  makeEdgeResolver,
  makeRng,
  roadRank,
  makeWeightedSampler,
  type DriverProfile,
  type EdgeOverrides,
  type EdgeStat,
  type ProfileMix,
  type RoadNetwork,
  type RunMetrics,
  type Trip,
} from '@tb/core';
import { run } from './exec';
import { sumo } from './paths';
import type { SumoNet } from './network';

export type RunSpec = {
  net: RoadNetwork;
  sumoNet: SumoNet;
  overrides: EdgeOverrides;
  trips: Trip[];
  profiles: DriverProfile[];
  mix: ProfileMix;
  seed: number;
  durationMinutes: number;
  warmupMinutes: number;
  meso: boolean;
  workDir: string;
  /** velocidade (km/h) por aresta com rede vazia; base da razao velocidade/livre. Ausente = limite da via. */
  freeSpeedKmh?: Record<string, number>;
};

export type RunOutput = { metrics: RunMetrics; edgeStats: Record<string, EdgeStat> };

const STEP_S = 0.5;
const MAX_DEPART_DELAY_S = 600; // viagem que nao entra na via em 10 min e descartada e conta 600 s de atraso
const DRAIN_MIN = 15;
const LOCAL = new Set(['residential', 'living_street']);

const xml = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '', parseAttributeValue: true, isArray: (n) => ['tripinfo', 'edge', 'interval'].includes(n) });

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const step = (s: number) => Math.max(STEP_S, Math.round(s / STEP_S) * STEP_S);

function vTypeXml(p: DriverProfile): string {
  const attrs: Record<string, string | number> = {
    id: p.id,
    vClass: p.vClass,
    length: p.lengthM,
    accel: p.accel,
    decel: p.decel,
    emergencyDecel: Math.max(p.decel + 2, 7),
    sigma: p.sigma,
    tau: Math.max(STEP_S, p.tauS),
    minGap: p.minGapM,
    speedFactor: 1, // fator individual vai em cada veiculo (sorteado com a seed, igual em original e proposta)
    speedDev: 0,
    // reacao nunca maior que o headway: no Krauss, tau < actionStepLength gera colisoes (411 -> 1 medido em Itatiba)
    actionStepLength: Math.min(step(p.actionStepS), Math.max(STEP_S, Math.floor(Math.max(STEP_S, p.tauS) / STEP_S) * STEP_S)),
    impatience: p.impatience,
    lcAssertive: p.lcAssertive,
    lcCooperative: p.lcCooperative,
    lcSpeedGain: p.lcSpeedGain,
    carFollowModel: 'Krauss',
  };
  if (p.driveAfterRedS >= 0) attrs.jmDriveAfterRedTime = p.driveAfterRedS;
  return `  <vType ${Object.entries(attrs).map(([k, v]) => `${k}="${v}"`).join(' ')}/>`;
}

/** Atribui perfil, fator de velocidade e app de rota a cada viagem com RNG da seed: identico entre cenarios. */
export function assignDrivers(trips: Trip[], profiles: DriverProfile[], mix: ProfileMix, seed: number) {
  const active = profiles.filter((p) => (mix[p.id] ?? 0) > 0);
  const sampler = makeWeightedSampler(active, (p) => mix[p.id] ?? 0);
  const rng = makeRng('drivers', seed);
  return trips.map((t) => {
    const p = sampler.sample(rng)!;
    // Box-Muller para variacao individual da velocidade desejada
    const u = Math.max(1e-9, rng());
    const g = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
    return {
      trip: t,
      profile: p,
      speedFactor: clamp(p.speedFactor + g * p.speedDev, 0.5, 1.6),
      rerouting: rng() < p.reroutingProbability,
    };
  });
}

export async function runSumo(spec: RunSpec): Promise<RunOutput> {
  const { sumoNet, net } = spec;
  const dir = spec.workDir;
  mkdirSync(dir, { recursive: true });
  const resolve = makeEdgeResolver(net, spec.overrides);
  const durS = spec.durationMinutes * 60;
  const warmS = spec.warmupMinutes * 60;

  const drivers = assignDrivers(spec.trips, spec.profiles, spec.mix, spec.seed);
  // conta TODAS as viagens da janela, inclusive as que nao tem rota neste cenario: mesma base em original e proposta
  const counted = new Set(spec.trips.filter((t) => t.departS >= warmS && t.departS < durS).map((t) => t.id));
  const lines = spec.profiles.map(vTypeXml);
  for (const d of drivers) {
    const from = resolve(d.trip.fromSegment);
    const to = resolve(d.trip.toSegment);
    if (!from || !to || from === to) continue;
    const sf = sumoNet.toSumo.get(from);
    const st = sumoNet.toSumo.get(to);
    if (!sf || !st) continue;
    const param = d.rerouting ? '<param key="has.rerouting.device" value="true"/>' : '';
    lines.push(
      `  <trip id="${d.trip.id}" type="${d.profile.id}" depart="${d.trip.departS}" from="${sf}" to="${st}" departLane="best" departSpeed="max" speedFactor="${d.speedFactor.toFixed(3)}">${param}</trip>`,
    );
  }
  writeFileSync(join(dir, 'trips.rou.xml'), `<routes>\n${lines.join('\n')}\n</routes>\n`);
  writeFileSync(
    join(dir, 'edgedata.add.xml'),
    `<additional>\n  <edgeData id="ed" file="edgedata.xml" begin="${warmS}" end="${durS}" excludeEmpty="true"/>\n</additional>\n`,
  );

  const args = [
    '-n', sumoNet.netFile,
    '-r', 'trips.rou.xml',
    '--additional-files', 'edgedata.add.xml',
    '--begin', '0',
    '--end', String(durS + DRAIN_MIN * 60),
    '--seed', String(spec.seed),
    '--step-length', String(STEP_S),
    '--tripinfo-output', 'tripinfo.xml',
    '--tripinfo-output.write-unfinished', 'true',
    '--time-to-teleport', '300',
    '--max-depart-delay', String(MAX_DEPART_DELAY_S),
    '--statistic-output', 'stats.xml',
    // colisao (ex.: perfil agressivo avancando vermelho) fica registrada, mas o carro nao e teleportado
    '--collision.action', 'warn',
    '--ignore-route-errors', 'true',
    // nao usar 'astar': no SUMO 1.28 A* + re-roteamento periodico causa segfault (reproduzido em Itatiba)
    '--routing-algorithm', 'dijkstra',
    // sem re-roteamento periodico: no SUMO 1.28 ele da segfault depois de um teleporte (reproduzido em Itatiba).
    // O device ainda escolhe a rota na partida com os tempos de viagem atuais (perfil 'aplicativo').
    // adaptation-interval padrao (1 s): com 10 s os 'aplicativos' se amontoavam no mesmo atalho
    // (76 vs 2 teleportes na mesma rodada em Itatiba)
    '--no-step-log', 'true',
    '--no-warnings', 'true',
    '--duration-log.disable', 'true',
  ];
  if (spec.meso) args.push('--mesosim', 'true', '--meso-junction-control', 'true');
  await run(sumo().sumo, args, dir);

  return parseOutputs(spec, dir, counted);
}

function parseOutputs(spec: RunSpec, dir: string, counted: Set<string>): RunOutput {
  const ti = xml.parse(readFileSync(join(dir, 'tripinfo.xml'), 'utf8'));
  const infos: any[] = ti.tripinfos?.tripinfo ?? [];
  const mine = infos.filter((t) => counted.has(String(t.id)));
  const done = mine.filter((t) => Number(t.arrival) >= 0);
  // tempo de viagem a partir do horario desejado: inclui a espera para entrar na via
  const durations = done.map((t) => Number(t.duration) + Number(t.departDelay ?? 0)).sort((a, b) => a - b);
  const neverInserted = counted.size - mine.length; // descartadas ou sem rota neste cenario
  const st = xml.parse(readFileSync(join(dir, 'stats.xml'), 'utf8'));
  const teleports = Number(st.statistics?.teleports?.total ?? 0);
  const q = (p: number) => (durations.length ? durations[Math.min(durations.length - 1, Math.floor(p * durations.length))] : 0);

  const ed = xml.parse(readFileSync(join(dir, 'edgedata.xml'), 'utf8'));
  const intervals: any[] = ed.meandata?.interval ?? [];
  const byId = new Map(spec.sumoNet.edges.map((e) => [e.id, e]));
  const edgeStats: Record<string, EdgeStat> = {};
  let vehM = 0, localVehM = 0, ss = 0, ssFree = 0;
  let mainLen = 0, mainRatioLen = 0;
  for (const iv of intervals)
    for (const e of iv.edge ?? []) {
      const id = spec.sumoNet.fromSumo.get(String(e.id));
      if (!id) continue;
      const edge = byId.get(id)!;
      const sampled = Number(e.sampledSeconds ?? 0);
      const speed = Number(e.speed ?? 0); // m/s
      if (!(sampled > 0)) continue;
      // aresta criada pela proposta (sentido invertido) usa a velocidade livre medida no sentido oposto
      const opposite = id.endsWith(':f') ? id.replace(/:f$/, ':b') : id.replace(/:b$/, ':f');
      const free = (spec.freeSpeedKmh?.[id] ?? spec.freeSpeedKmh?.[opposite] ?? edge.speedKmh) / 3.6;
      vehM += sampled * speed;
      if (LOCAL.has(edge.highway)) localVehM += sampled * speed;
      ss += sampled;
      ssFree += sampled * free; // razao = sum(t*v) / sum(t*v_livre), ponderada pelo tempo amostrado
      edgeStats[id] = { speedKmh: round1(speed * 3.6), flow: Number(e.entered ?? 0), waitingS: Number(e.waitingTime ?? 0) };
      // como a TomTom: velocidade atual / livre por trecho de via principal, sem peso por veiculo
      if (roadRank(edge.highway) >= 3 && free > 0) {
        mainLen += edge.lengthM;
        mainRatioLen += edge.lengthM * Math.min(1.5, speed / free);
      }
    }

  const metrics: RunMetrics = {
    seed: spec.seed,
    created: counted.size,
    completed: done.length,
    notCompleted: counted.size - done.length,
    teleports,
    meanTravelTimeS: durations.length ? round1(durations.reduce((a, b) => a + b, 0) / durations.length) : 0,
    p50TravelTimeS: q(0.5),
    p90TravelTimeS: q(0.9),
    totalDelayH: round3(
      (mine.reduce((a, t) => a + Number(t.timeLoss ?? 0) + Number(t.departDelay ?? 0), 0) + neverInserted * MAX_DEPART_DELAY_S) / 3600,
    ),
    totalWaitingH: round3(mine.reduce((a, t) => a + Number(t.waitingTime ?? 0), 0) / 3600),
    vehKm: round1(vehM / 1000),
    localVehKm: round1(localVehM / 1000),
    meanSpeedKmh: ss > 0 ? round1((vehM / ss) * 3.6) : 0,
    speedRatio: ssFree > 0 ? round3(vehM / ssFree) : 0,
    mainRoadSpeedRatio: mainLen > 0 ? round3(mainRatioLen / mainLen) : 0,
  };
  return { metrics, edgeStats };
}

const round1 = (x: number) => Math.round(x * 10) / 10;
const round3 = (x: number) => Math.round(x * 1000) / 1000;
