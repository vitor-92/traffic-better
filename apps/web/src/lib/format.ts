import type { JobStatus, OverrideState } from '@tb/core';

/** Funcoes puras de formatacao (pt-BR). */

const FINAL = new Set<JobStatus>(['succeeded', 'failed', 'canceled']);
export const isFinalStatus = (s: JobStatus) => FINAL.has(s);

export const STATUS_LABEL: Record<string, string> = {
  queued: 'Na fila',
  running: 'Em execucao',
  succeeded: 'Concluido',
  failed: 'Falhou',
  canceled: 'Cancelado',
  importing: 'Importando',
  ready: 'Pronta',
};

export const STATE_LABEL: Record<OverrideState, string> = {
  forward: 'Mao unica A→B',
  backward: 'Mao unica B→A',
  both: 'Mao dupla',
  closed: 'Fechada',
};

export const HIGHWAY_LABEL: Record<string, string> = {
  motorway: 'Rodovia expressa',
  trunk: 'Via expressa',
  primary: 'Arterial primaria',
  secondary: 'Arterial secundaria',
  tertiary: 'Coletora',
  unclassified: 'Via local (nao classificada)',
  residential: 'Residencial',
  living_street: 'Rua de convivencia',
  motorway_link: 'Acesso de rodovia',
  trunk_link: 'Acesso de via expressa',
  primary_link: 'Acesso arterial',
  secondary_link: 'Acesso arterial',
  tertiary_link: 'Acesso coletora',
};

const nf = (d: number) => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });

export function fmtNum(n: number | null | undefined, digits = 0): string {
  if (n == null || !Number.isFinite(n)) return '—';
  return nf(digits).format(n);
}

/** +12,3% / -4,0% */
export function fmtSigned(n: number | null | undefined, digits = 1, suffix = '%'): string {
  if (n == null || !Number.isFinite(n)) return '—';
  const s = nf(digits).format(Math.abs(n));
  return `${n > 0 ? '+' : n < 0 ? '−' : ''}${s}${suffix}`;
}

/** Segundos -> "4 min 05 s" ou "45 s". */
export function fmtDuration(s: number | null | undefined): string {
  if (s == null || !Number.isFinite(s)) return '—';
  const t = Math.round(s);
  if (t < 60) return `${t} s`;
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = t % 60;
  if (h) return `${h} h ${String(m).padStart(2, '0')} min`;
  return `${m} min ${String(sec).padStart(2, '0')} s`;
}

export function fmtDistance(m: number): string {
  return m >= 1000 ? `${fmtNum(m / 1000, m >= 10_000 ? 0 : 1)} km` : `${fmtNum(m)} m`;
}

export function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

/** Tempo estimado de import (~3 s por bloco sem cache). */
export function importEstimate(tiles: number): string {
  const s = tiles * 3;
  if (s < 60) return `cerca de ${s} s`;
  return `cerca de ${Math.ceil(s / 60)} min`;
}

export function progressText(done: number, total: number, label?: string): string {
  if (label) return label;
  if (!total) return 'Aguardando...';
  return `${done} de ${total}`;
}

export function progressPct(done: number, total: number): number {
  if (!total) return 0;
  return Math.max(0, Math.min(100, Math.round((done / total) * 100)));
}

/** Variacao relativa (prop - base) / base; null quando base invalida. */
export function relChange(base: number | null | undefined, prop: number | null | undefined): number | null {
  if (base == null || prop == null || !Number.isFinite(base) || !Number.isFinite(prop) || base === 0) return null;
  return (prop - base) / base;
}

export function mean(xs: number[]): number {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN;
}
