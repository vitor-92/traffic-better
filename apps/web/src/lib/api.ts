import type { ProposalWarning, SimulationRequest } from '@tb/core';
import type { ApiErrorBody, Job, Place, Profile, Region, RegionDetail, SimulationDetail } from './types';

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details: Record<string, unknown> = {},
  ) {
    super(message);
  }
  get warnings(): ProposalWarning[] {
    return (this.details.warnings as ProposalWarning[] | undefined) ?? [];
  }
}

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers: init?.body ? { 'Content-Type': 'application/json', ...init.headers } : init?.headers,
    });
  } catch {
    throw new ApiError(0, 'NETWORK', 'Sem conexao com o servidor.');
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as ApiErrorBody | null;
    const { code = 'HTTP_' + res.status, message = `Erro ${res.status}`, ...rest } = body?.error ?? {};
    throw new ApiError(res.status, code, message, rest);
  }
  return (await res.json()) as T;
}

export const api = {
  geocode: (q: string) => call<Place[]>(`/api/geocode?q=${encodeURIComponent(q)}`),
  listRegions: () => call<Region[]>('/api/regions'),
  createRegion: (input: { name: string; center: [number, number]; radiusM: number }) =>
    call<{ region: Region; job: Job }>('/api/regions', { method: 'POST', body: JSON.stringify(input) }),
  getRegion: (id: string) => call<RegionDetail>(`/api/regions/${encodeURIComponent(id)}`),
  getJob: (id: string) => call<Job>(`/api/jobs/${encodeURIComponent(id)}`),
  profiles: () => call<Profile[]>('/api/profiles'),
  createSimulation: (req: SimulationRequest) =>
    call<{ simulation: SimulationDetail['simulation']; job: Job }>('/api/simulations', {
      method: 'POST',
      body: JSON.stringify(req),
    }),
  getSimulation: (id: string) => call<SimulationDetail>(`/api/simulations/${encodeURIComponent(id)}`),
};

/** URL da rede (versionada pelo hash para o cache imutavel do navegador). */
export const networkUrl = (regionId: string, hash: string) =>
  `/api/regions/${encodeURIComponent(regionId)}/network?h=${hash.slice(0, 16)}`;
