import { describe, expect, it } from 'vitest';
import { computeScore, type RunMetrics } from '../src';

const run = (seed: number, delay: number, extra: Partial<RunMetrics> = {}): RunMetrics => ({
  seed,
  created: 1000,
  completed: 950,
  notCompleted: 50,
  teleports: 0,
  meanTravelTimeS: 400,
  p50TravelTimeS: 350,
  p90TravelTimeS: 800,
  totalDelayH: delay,
  totalWaitingH: delay / 2,
  vehKm: 5000,
  localVehKm: 1000,
  meanSpeedKmh: 30,
  speedRatio: 0.6,
  mainRoadSpeedRatio: 0.7,
  ...extra,
});

describe('computeScore', () => {
  it('proposta igual ao original da score 0 e nao significativo', () => {
    const base = [run(1, 100), run(2, 110), run(3, 90)];
    const s = computeScore(base, base, { inaccessibleFraction: 0, changedSegments: 0 });
    expect(s.score).toBe(0);
    expect(s.significant).toBe(false);
  });

  it('reducao consistente de atraso e significativa', () => {
    const base = [run(1, 100), run(2, 110), run(3, 90)];
    const prop = [run(1, 80), run(2, 87), run(3, 73)];
    const s = computeScore(base, prop, { inaccessibleFraction: 0, changedSegments: 4 });
    expect(s.score).toBeGreaterThan(0);
    expect(s.significant).toBe(true);
    expect(s.ciLow).toBeLessThanOrEqual(s.score);
  });

  it('base sem atraso nao divide por zero', () => {
    const s = computeScore([run(1, 0)], [run(1, 0)], { inaccessibleFraction: 0, changedSegments: 0 });
    expect(Number.isFinite(s.score)).toBe(true);
  });

  it('penaliza trechos inacessiveis e trafego em vias locais', () => {
    const base = [run(1, 100)];
    const prop = [run(1, 100, { localVehKm: 1500 })];
    const s = computeScore(base, prop, { inaccessibleFraction: 0.1, changedSegments: 0 });
    expect(s.score).toBeLessThan(-10);
  });
});
