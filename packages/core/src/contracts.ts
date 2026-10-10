import { z } from 'zod';
import type { RunMetrics, ScoreResult } from './score';
import type { ProposalWarning } from './types';

/** Contratos da API e dos jobs (tb-backend). Fonte unica para web e worker. */

const lonLat = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]);

/**
 * Versao do motor+metricas. Mudou = cache de rodadas e ranking novos.
 * tb-0.3: espera de insercao e teleportes nas metricas. tb-0.4: origem/destino so no componente conexo, colisao sem teleporte.
 */
// tb-0.5: retornos no SUMO, reacao <= headway. tb-0.6: re-roteamento so na partida (bug do SUMO 1.28).
// tb-0.7: razao por via principal (comparavel a TomTom) e calibracao sem travamento.
// tb-0.8: adaptacao padrao dos tempos de viagem no re-roteamento (menos travamento).
export const ENGINE_VERSION = 'sumo-1.28.0+tb-0.8';
export const OFFICIAL_SEEDS = 5; // 3 seeds deram IC de +-19 pp em Itatiba 1 km; 5 reduzem a meia-largura ~50%

export const LIMITS = {
  minRadiusM: 300,
  maxRadiusM: 10_000,
  maxZones: 20,
  maxFlows: 30,
  maxFlowVph: 5_000,
  maxSeeds: 5,
  durationMinutes: 60,
  warmupMinutes: 10,
} as const;

export const CreateRegionInput = z.object({
  name: z.string().trim().min(1).max(120),
  center: lonLat,
  radiusM: z.number().int().min(LIMITS.minRadiusM).max(LIMITS.maxRadiusM),
});
export type CreateRegionInput = z.infer<typeof CreateRegionInput>;

export const OverrideStateSchema = z.enum(['forward', 'backward', 'both', 'closed']);
export const OverridesSchema = z
  .record(z.string().startsWith('seg:'), OverrideStateSchema)
  .refine((o) => Object.keys(o).length <= 2000, { message: 'maximo de 2000 trechos alterados' });

export const ZoneSchema = z.object({
  id: z.string().regex(/^[a-zA-Z0-9_-]{1,32}$/),
  name: z.string().trim().min(1).max(60),
  center: lonLat,
  radiusM: z.number().min(50).max(3000),
});
export const FlowSchema = z.object({
  id: z.string().regex(/^[a-zA-Z0-9_-]{1,32}$/),
  from: z.string(),
  to: z.string(),
  vehiclesPerHour: z.number().int().min(1).max(LIMITS.maxFlowVph),
});

export const DemandInput = z
  .object({
    backgroundScale: z.number().min(0).max(3).default(1),
    zones: z.array(ZoneSchema).max(LIMITS.maxZones).default([]),
    flows: z.array(FlowSchema).max(LIMITS.maxFlows).default([]),
  })
  .refine((d) => d.flows.every((f) => d.zones.some((z) => z.id === f.from) && d.zones.some((z) => z.id === f.to)), {
    message: 'fluxo aponta para zona inexistente',
  })
  .refine((d) => d.backgroundScale > 0 || d.flows.length > 0, { message: 'demanda vazia' })
  .refine((d) => new Set(d.zones.map((z) => z.id)).size === d.zones.length, { message: 'ids de zona repetidos' })
  .refine((d) => new Set(d.flows.map((f) => f.id)).size === d.flows.length, { message: 'ids de fluxo repetidos' });
export type DemandInput = z.infer<typeof DemandInput>;

export const SimulationRequest = z.object({
  regionId: z.string().min(1),
  proposalName: z.string().trim().min(1).max(80),
  author: z.string().trim().min(1).max(40),
  description: z.string().trim().max(500).optional(),
  overrides: OverridesSchema,
  demand: DemandInput,
  profileMix: z.record(z.string(), z.number().min(0).max(100)).optional(), // ausente = mix padrao
  seeds: z.number().int().min(1).max(LIMITS.maxSeeds).default(OFFICIAL_SEEDS),
});
export type SimulationRequest = z.infer<typeof SimulationRequest>;

/** Rodada oficial (entra no ranking): cenario padrao e exatamente OFFICIAL_SEEDS seeds. Mesma regra no web e no worker. */
export function isOfficialRequest(
  r: { demand: { backgroundScale: number; flows: unknown[] }; seeds: number },
  mixIsDefault: boolean,
) {
  return mixIsDefault && r.demand.backgroundScale === 1 && r.demand.flows.length === 0 && r.seeds === OFFICIAL_SEEDS;
}

export type JobKind = 'import' | 'simulate';
export type JobStatus = 'queued' | 'running' | 'succeeded' | 'failed' | 'canceled';
export type JobView = {
  id: string;
  kind: JobKind;
  status: JobStatus;
  progressDone: number;
  progressTotal: number;
  progressLabel: string;
  error?: { code: string; message: string };
  resultRef?: string; // regionId (import) ou simulationId (simulate)
};

export type RealTrafficSample = {
  segmentId: string;
  name?: string;
  edgeId: string;
  lon: number;
  lat: number;
  realKmh: number;
  freeFlowKmh: number;
  confidence: number;
};
export type RealTraffic = {
  source: 'tomtom' | 'default-target';
  measuredAt?: string;
  targetSpeedRatio: number;
  samples: RealTrafficSample[];
};

export type EdgeStat = { speedKmh: number; flow: number; waitingS: number };

export type SimulationOutcome = {
  engineVersion: string;
  scenario: { official: boolean; seeds: number[]; trips: number; durationMinutes: number; warmupMinutes: number; backgroundVph: number };
  profileMix: Record<string, number>;
  validation: { warnings: ProposalWarning[]; inaccessibleFraction: number; changedSegments: number };
  base: RunMetrics[];
  prop: RunMetrics[];
  score: ScoreResult;
  edgeStats: { base: Record<string, EdgeStat>; prop: Record<string, EdgeStat> }; // media das seeds
  realComparison?: {
    source: RealTraffic['source'];
    measuredAt?: string;
    targetSpeedRatio: number;
    simulatedSpeedRatio: number;
    mapePct?: number; // erro medio percentual vs velocidade real por trecho (so com TomTom)
    samples: (RealTrafficSample & { simKmh?: number })[];
  };
};

export const ERROR_CODES = {
  AREA_TOO_LARGE: 'Area maior que o limite de 10 km de raio.',
  INVALID_INPUT: 'Entrada invalida.',
  NOT_FOUND: 'Nao encontrado.',
  PROPOSAL_DISCONNECTED: 'A proposta isola trechos da rede. Corrija os erros antes de simular.',
  REGION_NOT_READY: 'A regiao ainda esta sendo importada.',
  INVALID_PROFILE_MIX: 'Mix de perfis invalido.',
  EMPTY_NETWORK: 'Nenhuma via para carros encontrada na area.',
  OVERPASS_UNAVAILABLE: 'Servico do OpenStreetMap indisponivel. Tente de novo em alguns minutos.',
  SIMULATION_FAILED: 'Falha ao rodar a simulacao.',
  IMPORT_FAILED: 'Falha ao importar a area.',
  TOO_MANY_IMPORTS: 'Ja existe importacao em andamento. Aguarde terminar e tente de novo.',
  GEOCODER_UNAVAILABLE: 'Busca de endereco indisponivel no momento.',
  TOO_MANY_SIMULATIONS: 'Muitas simulacoes na fila. Aguarde alguns minutos e tente de novo.',
  PAYLOAD_TOO_LARGE: 'Requisicao grande demais.',
} as const;
export type ErrorCode = keyof typeof ERROR_CODES;
