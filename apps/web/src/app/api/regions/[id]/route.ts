import { regions, simulations } from '@tb/db';
import { apiError } from '@/lib/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const region = regions.get(id);
  if (!region) return apiError('NOT_FOUND', 404, { message: 'Regiao nao encontrada.' });
  return Response.json(
    { region, ranking: simulations.ranking(id), simulations: simulations.listByRegion(id) },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
