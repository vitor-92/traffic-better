import type { SimulationOutcome } from '@tb/core';
import { proposals, simulations, storage } from '@tb/db';
import { apiError } from '@/lib/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const simulation = simulations.get(id);
  if (!simulation) return apiError('NOT_FOUND', 404, { message: 'Simulacao nao encontrada.' });
  const proposal = proposals.get(simulation.proposalId) ?? null;
  let outcome: SimulationOutcome | null = null;
  if (simulation.status === 'succeeded' && simulation.outcomeKey && storage.has(simulation.outcomeKey))
    outcome = storage.getJson<SimulationOutcome>(simulation.outcomeKey);
  return Response.json({ simulation, proposal, outcome }, { headers: { 'Cache-Control': 'no-store' } });
}
