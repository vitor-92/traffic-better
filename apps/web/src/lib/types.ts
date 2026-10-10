import type { DriverProfile, JobView, SimulationOutcome } from '@tb/core';
import type { ProposalRow, RegionRow, SimulationRow } from '@tb/db';

// Tipos de resposta da API (somente tipos: nada de @tb/db entra no bundle do navegador).

export type Region = RegionRow;
export type Job = JobView;
export type Profile = DriverProfile;

export type RankingRow = {
  simulationId: string;
  proposalId: string;
  name: string;
  author: string;
  overridesHash: string;
  score: number;
  ciLow: number;
  ciHigh: number;
  significant: boolean;
  scoreVersion: number;
  engineVersion: string;
  finishedAt: string;
};

export type RegionSimulation = SimulationRow & { proposalName: string; author: string };

export type RegionDetail = { region: Region; ranking: RankingRow[]; simulations: RegionSimulation[] };

export type SimulationDetail = {
  simulation: SimulationRow;
  proposal: ProposalRow | null;
  outcome: SimulationOutcome | null;
};

export type Place = { name: string; lon: number; lat: number };

export type ApiErrorBody = { error: { code: string; message: string; [k: string]: unknown } };
