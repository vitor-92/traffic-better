import { regions, storage } from '@tb/db';
import { apiError } from '@/lib/server/http';
import { networkKey } from '@/lib/server/networks';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Serve o RoadNetwork gzip direto do storage (ADR 0004), sem descomprimir no servidor. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const region = regions.get(id);
  if (!region) return apiError('NOT_FOUND', 404, { message: 'Regiao nao encontrada.' });
  if (region.status !== 'ready' || !region.networkHash) return apiError('REGION_NOT_READY', 409);
  const key = networkKey(region.networkHash);
  if (!storage.has(key)) return apiError('NOT_FOUND', 404, { message: 'Arquivo da rede nao encontrado no storage.' });

  const etag = `"${region.networkHash}"`;
  if (req.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers: { ETag: etag } });

  const buf = storage.getRaw(key);
  return new Response(new Uint8Array(buf), {
    headers: {
      'Content-Type': 'application/json',
      'Content-Encoding': 'gzip',
      'Content-Length': String(buf.length),
      'Cache-Control': 'public, max-age=31536000, immutable',
      ETag: etag,
    },
  });
}
