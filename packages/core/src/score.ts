/** Score v1 (tb-scoring-ranking). Rodadas pareadas por seed: original x proposta. */
export const SCORE_VERSION = 1;

export type RunMetrics = {
  seed: number;
  created: number; // viagens criadas apos warm-up
  completed: number;
  notCompleted: number; // nao inseridas (descartadas), sem rota ou ainda em rede ao final
  teleports: number; // veiculos teletransportados pelo SUMO (presos): contam contra
  meanTravelTimeS: number;
  p50TravelTimeS: number;
  p90TravelTimeS: number;
  totalDelayH: number; // timeLoss + espera para entrar na via; viagem nao inserida conta 600 s
  totalWaitingH: number; // tempo parado
  vehKm: number;
  localVehKm: number; // km em residential/living_street
  meanSpeedKmh: number;
  speedRatio: number; // velocidade / livre ponderada pelo tempo de todos os veiculos (sente congestionamento)
  mainRoadSpeedRatio: number; // media por trecho de via principal, ponderada por comprimento (comparavel a TomTom)
};

export type Penalties = { inaccessibleFraction: number; changedSegments: number };

const rel = (base: number, prop: number) => (base > 0 ? (base - prop) / base : 0);

export function gainOf(base: RunMetrics, prop: RunMetrics): number {
  return (
    0.4 * rel(base.totalDelayH, prop.totalDelayH) +
    0.25 * rel(base.p90TravelTimeS, prop.p90TravelTimeS) +
    0.15 * rel(base.totalWaitingH, prop.totalWaitingH) +
    0.2 * (base.created > 0 ? (prop.completed - prop.teleports - (base.completed - base.teleports)) / base.created : 0)
  );
}

// t de Student bicaudal 95% por graus de liberdade
const T95 = [NaN, 12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228];

export type ScoreResult = {
  scoreVersion: number;
  score: number;
  ciLow: number;
  ciHigh: number;
  significant: boolean;
  gainPct: number;
  penaltyPct: number;
  perSeedGainPct: number[];
  breakdown: Record<string, number>;
};

export function computeScore(base: RunMetrics[], prop: RunMetrics[], pen: Penalties): ScoreResult {
  const pairs = base
    .map((b) => [b, prop.find((p) => p.seed === b.seed)] as const)
    .filter((x): x is readonly [RunMetrics, RunMetrics] => !!x[1]);
  if (!pairs.length) throw new Error('sem rodadas pareadas por seed');
  const gains = pairs.map(([b, p]) => gainOf(b, p));
  const n = gains.length;
  const mean = gains.reduce((a, b) => a + b, 0) / n;
  const sd = n > 1 ? Math.sqrt(gains.reduce((a, g) => a + (g - mean) ** 2, 0) / (n - 1)) : 0;
  const half = n > 1 ? (T95[Math.min(n - 1, 10)] ?? 1.96) * (sd / Math.sqrt(n)) : 0;

  const sum = (rs: RunMetrics[], k: keyof RunMetrics) => rs.reduce((a, r) => a + (r[k] as number), 0);
  const localIncrease = Math.max(0, -rel(sum(base, 'localVehKm'), sum(prop, 'localVehKm')));
  const penalty =
    1.0 * pen.inaccessibleFraction + 0.1 * Math.min(1, pen.changedSegments / 100) + 0.2 * localIncrease;

  const pick = (k: keyof RunMetrics) => rel(sum(base, k), sum(prop, k)) * 100;
  return {
    scoreVersion: SCORE_VERSION,
    score: round2((mean - penalty) * 100),
    ciLow: round2((mean - half - penalty) * 100),
    ciHigh: round2((mean + half - penalty) * 100),
    significant: n > 1 && mean - half - penalty > 0,
    gainPct: round2(mean * 100),
    penaltyPct: round2(penalty * 100),
    perSeedGainPct: gains.map((g) => round2(g * 100)),
    breakdown: {
      delayReductionPct: round2(pick('totalDelayH')),
      p90ReductionPct: round2(pick('p90TravelTimeS')),
      waitingReductionPct: round2(pick('totalWaitingH')),
      completedDelta: sum(prop, 'completed') - sum(base, 'completed'),
      localVehKmIncreasePct: round2(localIncrease * 100),
      inaccessiblePct: round2(pen.inaccessibleFraction * 100),
      changedSegments: pen.changedSegments,
    },
  };
}

function round2(x: number) {
  return Math.round(x * 100) / 100;
}
