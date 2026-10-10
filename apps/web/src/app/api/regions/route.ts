import { CreateRegionInput, LIMITS, MAX_TILES, planImport } from '@tb/core';
import { jobs, regions, transaction } from '@tb/db';
import { apiError, bodyTooLarge, jobView, rateLimited, readJson, zodMessage } from '@/lib/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  return Response.json(regions.list(), { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(req: Request) {
  if (bodyTooLarge(req)) return apiError('PAYLOAD_TOO_LARGE', 413);
  if (rateLimited(req, 'import', 10, 3600_000)) return apiError('TOO_MANY_IMPORTS', 429);
  const body = await readJson(req);
  const radius = (body as { radiusM?: unknown } | undefined)?.radiusM;
  if (typeof radius === 'number' && radius > LIMITS.maxRadiusM) return apiError('AREA_TOO_LARGE', 400);
  const parsed = CreateRegionInput.safeParse(body);
  if (!parsed.success) return apiError('INVALID_INPUT', 400, { message: zodMessage(parsed.error) });
  const input = parsed.data;

  const [lon, lat] = input.center;
  if (planImport(lat, lon, input.radiusM).length > MAX_TILES) return apiError('AREA_TOO_LARGE', 400);

  // limite global (na fila + em execucao) checado e aplicado na mesma transacao: dois POSTs simultaneos nao furam o teto
  const created = transaction(() => {
    if (jobs.activeCount('import') >= 2) return null;
    const region = regions.create(input);
    const job = jobs.enqueue('import', { regionId: region.id }, region.id);
    regions.attachImportJob(region.id, job.id);
    return { region: regions.get(region.id)!, job };
  });
  if (!created) return apiError('TOO_MANY_IMPORTS', 429);
  return Response.json({ region: created.region, job: jobView(created.job) }, { status: 201 });
}
