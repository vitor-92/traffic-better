import { jobs } from '@tb/db';
import { apiError, jobView } from '@/lib/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const job = jobs.get(id);
  if (!job) return apiError('NOT_FOUND', 404, { message: 'Job nao encontrado.' });
  return Response.json(jobView(job), { headers: { 'Cache-Control': 'no-store' } });
}
