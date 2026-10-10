import type { RunMetrics } from '@tb/core';
import { mean, relChange } from './format';

/** Linhas da tabela original x proposta (medias das seeds). Funcao pura. */

export type MetricKey = Exclude<keyof RunMetrics, 'seed'>;
export type MetricRow = {
  key: MetricKey;
  label: string;
  unit: 'n' | 's' | 'h' | 'km' | 'kmh' | 'ratio';
  better: 'up' | 'down';
  base: number;
  prop: number;
  change: number | null; // relativo
  verdict: 'melhor' | 'pior' | 'igual' | null;
};

export const METRICS: { key: MetricKey; label: string; unit: MetricRow['unit']; better: 'up' | 'down' }[] = [
  { key: 'created', label: 'Viagens criadas', unit: 'n', better: 'up' },
  { key: 'completed', label: 'Viagens concluidas', unit: 'n', better: 'up' },
  { key: 'meanTravelTimeS', label: 'Tempo medio de viagem', unit: 's', better: 'down' },
  { key: 'p50TravelTimeS', label: 'Tempo de viagem p50', unit: 's', better: 'down' },
  { key: 'p90TravelTimeS', label: 'Tempo de viagem p90', unit: 's', better: 'down' },
  { key: 'totalDelayH', label: 'Atraso total (veic-h)', unit: 'h', better: 'down' },
  { key: 'totalWaitingH', label: 'Tempo parado (h)', unit: 'h', better: 'down' },
  { key: 'vehKm', label: 'Km rodados', unit: 'km', better: 'down' },
  { key: 'meanSpeedKmh', label: 'Velocidade media', unit: 'kmh', better: 'up' },
  { key: 'speedRatio', label: 'Razao velocidade / livre (todos os veiculos)', unit: 'ratio', better: 'up' },
  { key: 'mainRoadSpeedRatio', label: 'Razao velocidade / livre (vias principais)', unit: 'ratio', better: 'up' },
];

const EPS = 0.005; // variacao < 0,5% = igual

export function metricRows(base: RunMetrics[], prop: RunMetrics[]): MetricRow[] {
  return METRICS.map((m) => {
    const b = mean(base.map((r) => r[m.key]));
    const p = mean(prop.map((r) => r[m.key]));
    const change = relChange(b, p);
    let verdict: MetricRow['verdict'] = null;
    if (change != null) {
      if (Math.abs(change) < EPS) verdict = 'igual';
      else verdict = (change > 0) === (m.better === 'up') ? 'melhor' : 'pior';
    }
    return { ...m, base: b, prop: p, change, verdict };
  });
}

export const BREAKDOWN_LABEL: Record<string, string> = {
  delayReductionPct: 'Reducao do atraso total (%)',
  p90ReductionPct: 'Reducao do tempo p90 (%)',
  waitingReductionPct: 'Reducao do tempo parado (%)',
  completedDelta: 'Viagens concluidas a mais (soma das seeds)',
  localVehKmIncreasePct: 'Aumento de km em ruas locais (%)',
  inaccessiblePct: 'Trechos inacessiveis (%)',
  changedSegments: 'Trechos alterados',
};
