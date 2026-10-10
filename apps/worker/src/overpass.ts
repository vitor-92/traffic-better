import {
  buildOverpassQuery,
  children,
  FILTER_VERSION,
  mergeOverpass,
  tileKey,
  tileToBBox,
  type Detail,
  type OverpassJson,
  type Tile,
} from '@tb/core';
import { storage } from '@tb/db';
import { JobError, type Progress } from './errors';

// rotaciona entre instancias publicas a cada tentativa (uma fora do ar nao derruba o import)
const OVERPASS_URLS = (
  process.env.OVERPASS_URLS ||
  process.env.OVERPASS_URL ||
  'https://overpass-api.de/api/interpreter,https://overpass.private.coffee/api/interpreter,https://overpass.kumi.systems/api/interpreter'
)
  .split(',')
  .map((u) => u.trim())
  .filter(Boolean);
const USER_AGENT = 'TrafficBetter/0.1 (+https://github.com/vitor-92/traffic-better)';
const CACHE_TTL_MS = 14 * 24 * 3600_000;
const CONCURRENCY = 2;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function fetchTile(tile: Tile, detail: Detail, attempt = 0): Promise<OverpassJson> {
  const key = `osm-tiles/${tileKey(tile, detail, FILTER_VERSION)}.json.gz`;
  if (storage.has(key)) {
    const cached = storage.getJson<OverpassJson & { fetchedAt: number }>(key);
    if (Date.now() - cached.fetchedAt < CACHE_TTL_MS) return cached;
  }

  const url = OVERPASS_URLS[attempt % OVERPASS_URLS.length];
  const subdivide = async () => {
    const parts: OverpassJson[] = [];
    for (const c of children(tile)) parts.push(await fetchTile(c, detail));
    return mergeOverpass(parts);
  };
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': USER_AGENT },
      body: 'data=' + encodeURIComponent(buildOverpassQuery(tileToBBox(tile), detail)),
      signal: AbortSignal.timeout(180_000),
    });
  } catch (e) {
    // timeout/conexao derrubada costuma ser resposta grande demais: tenta blocos menores
    if (attempt === 2 && tile.z < 14) return subdivide(); // so um nivel: queda total do servico nao vira cascata
    if (attempt >= 5) throw new JobError('OVERPASS_UNAVAILABLE', `rede: ${(e as Error).message}`, true);
    await sleep(2 ** attempt * 2000 + Math.random() * 1000);
    return fetchTile(tile, detail, attempt + 1);
  }

  if (res.status === 429 || res.status >= 500) {
    if (attempt >= 5) throw new JobError('OVERPASS_UNAVAILABLE', `overpass ${res.status} apos ${attempt} tentativas`, true);
    await sleep(2 ** attempt * 2000 + Math.random() * 1000);
    return fetchTile(tile, detail, attempt + 1);
  }
  if (!res.ok) throw new JobError('OVERPASS_UNAVAILABLE', `overpass ${res.status} em ${url}`, true);

  let json: OverpassJson;
  try {
    json = (await res.json()) as OverpassJson;
  } catch {
    if (attempt >= 5) throw new JobError('OVERPASS_UNAVAILABLE', 'resposta invalida da Overpass', true);
    return fetchTile(tile, detail, attempt + 1);
  }
  if (json.remark?.includes('runtime error')) {
    // tile denso demais: subdivide em 4
    if (tile.z >= 15) throw new JobError('OVERPASS_UNAVAILABLE', `tile ${key} denso demais mesmo em z15`);
    return subdivide();
  }
  storage.putJson(key, { ...json, fetchedAt: Date.now() });
  return json;
}

/** Alguma instancia da Overpass responde? Evita esperar minutos de retry quando o servico inteiro caiu. */
export async function overpassAvailable(): Promise<boolean> {
  for (const url of OVERPASS_URLS) {
    try {
      const res = await fetch(url.replace(/interpreter$/, 'status'), {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(10_000),
      });
      if (res.ok) return true;
    } catch {
      // tenta a proxima instancia
    }
  }
  return false;
}

export async function fetchArea(plan: { tile: Tile; detail: Detail }[], progress: Progress): Promise<OverpassJson> {
  const results: OverpassJson[] = [];
  let next = 0;
  let done = 0;
  progress(0, plan.length, 'blocos OSM');
  let failed = false; // primeiro erro para as demais filas: sem downloads nem progresso fantasma durante o fallback
  const worker = async () => {
    while (next < plan.length && !failed) {
      const p = plan[next++];
      try {
        results.push(await fetchTile(p.tile, p.detail));
      } catch (e) {
        failed = true;
        throw e;
      }
      if (!failed) progress(++done, plan.length, 'blocos OSM');
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, plan.length) }, worker));
  return mergeOverpass(results);
}
