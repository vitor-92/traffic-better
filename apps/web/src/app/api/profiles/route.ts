import { loadProfiles } from '@tb/db';
import { apiError } from '@/lib/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    return Response.json(loadProfiles());
  } catch (e) {
    return apiError('INVALID_PROFILE_MIX', 500, { message: `Falha ao carregar perfis: ${(e as Error).message}` });
  }
}
