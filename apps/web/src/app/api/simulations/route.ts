import { normalizeOverrides, SimulationRequest, validateMix, validateProposal, type DriverProfile } from '@tb/core';
import { jobs, loadProfiles, proposals, regions, simulations, transaction } from '@tb/db';
import { apiError, bodyTooLarge, jobView, rateLimited, readJson, zodMessage } from '@/lib/server/http';

const MAX_QUEUED_SIMULATIONS = 20;
import { loadNetwork } from '@/lib/server/networks';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  if (bodyTooLarge(req)) return apiError('PAYLOAD_TOO_LARGE', 413);
  if (rateLimited(req, 'simulate', 20, 3600_000)) return apiError('TOO_MANY_SIMULATIONS', 429);
  const parsed = SimulationRequest.safeParse(await readJson(req));
  if (!parsed.success) return apiError('INVALID_INPUT', 400, { message: zodMessage(parsed.error) });
  const body = parsed.data;

  const region = regions.get(body.regionId);
  if (!region) return apiError('NOT_FOUND', 404, { message: 'Regiao nao encontrada.' });
  if (region.status !== 'ready' || !region.networkHash) return apiError('REGION_NOT_READY', 409);

  const net = loadNetwork(region.networkHash);
  // revalidacao no servidor: o cliente nunca e a fonte de verdade
  const validation = validateProposal(net, body.overrides);
  if (validation.warnings.some((w) => w.severity === 'error'))
    return apiError('PROPOSAL_DISCONNECTED', 422, { warnings: validation.warnings });

  if (body.profileMix) {
    let profiles: DriverProfile[];
    try {
      profiles = loadProfiles();
    } catch (e) {
      return apiError('INVALID_PROFILE_MIX', 500, { message: `Falha ao carregar perfis: ${(e as Error).message}` });
    }
    const err = validateMix(body.profileMix, profiles);
    if (err) return apiError('INVALID_PROFILE_MIX', 422, { message: `Mix de perfis invalido: ${err}.` });
  }

  const { overrides } = normalizeOverrides(net, body.overrides);
  const request = { ...body, overrides };
  // proposta + simulacao + job numa transacao: nada fica 'queued' para sempre sem job
  const out = transaction(() => {
    if (jobs.activeCount('simulate') >= MAX_QUEUED_SIMULATIONS) return null;
    const proposal = proposals.create({
      regionId: region.id,
      name: body.proposalName,
      author: body.author,
      description: body.description,
      overrides,
    });
    const created = simulations.create({ regionId: region.id, proposalId: proposal.id, request });
    const job = jobs.enqueue('simulate', { simulationId: created.id }, created.id);
    simulations.attachJob(created.id, job.id);
    return { simulation: simulations.get(created.id)!, job };
  });
  if (!out) return apiError('TOO_MANY_SIMULATIONS', 429);
  return Response.json({ simulation: out.simulation, job: jobView(out.job) }, { status: 201 });
}
