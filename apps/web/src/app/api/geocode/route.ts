import { apiError } from '@/lib/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const UA = 'TrafficBetter/0.1 (+https://github.com/vitor-92/traffic-better)';
type Place = { name: string; lon: number; lat: number };

// Cache em memoria por consulta + fila de 1 requisicao/s (politica de uso do Nominatim).
const cache = new Map<string, Place[]>();
const MAX_CACHE = 500;
let lastCall = 0;
let chain: Promise<unknown> = Promise.resolve();

function throttled<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(async () => {
    const wait = lastCall + 1100 - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastCall = Date.now();
    return fn();
  });
  chain = run.catch(() => undefined);
  return run;
}

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams.get('q')?.trim().replace(/\s+/g, ' ') ?? '';
  if (q.length < 3 || q.length > 200) return apiError('INVALID_INPUT', 400, { message: 'Digite ao menos 3 caracteres.' });
  const key = q.toLowerCase();
  const hit = cache.get(key);
  if (hit) return Response.json(hit);

  try {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&q=${encodeURIComponent(q)}`;
    const res = await throttled(() =>
      fetch(url, {
        headers: { 'User-Agent': UA, 'Accept-Language': 'pt-BR,pt;q=0.9' },
        signal: AbortSignal.timeout(10_000),
      }),
    );
    if (!res.ok) return apiError('GEOCODER_UNAVAILABLE', 502);
    const raw = (await res.json()) as { display_name: string; lon: string; lat: string }[];
    const places: Place[] = raw.map((r) => ({ name: r.display_name, lon: Number(r.lon), lat: Number(r.lat) }));
    cache.set(key, places);
    if (cache.size > MAX_CACHE) cache.delete(cache.keys().next().value!);
    return Response.json(places);
  } catch {
    return apiError('GEOCODER_UNAVAILABLE', 502);
  }
}
