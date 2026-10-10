import { spawn } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import {
  bboxFromRadius,
  CAR_HIGHWAYS_FULL,
  CAR_HIGHWAYS_MAJOR,
  FULL_DETAIL_RADIUS_M,
  type OverpassJson,
} from '@tb/core';
import { repoRoot, storage } from '@tb/db';
import { JobError, type Progress } from './errors';

/**
 * Fonte OSM propria (ADR 0008): extrato regional da Geofabrik (.osm.pbf) processado localmente com pyosmium.
 * Usada quando a Overpass publica esta fora do ar, ou sempre com TB_OSM_SOURCE=pbf.
 */

const INDEX_URL = 'https://download.geofabrik.de/index-v1.json';
const PBF_MAX_AGE_MS = 30 * 24 * 3600_000;

type Ring = [number, number][];
type Feature = {
  properties: { id: string; name: string; urls: { pbf: string } };
  geometry: { type: 'Polygon'; coordinates: Ring[] } | { type: 'MultiPolygon'; coordinates: Ring[][] } | null;
};

function python(): string {
  const win = process.platform === 'win32';
  const p = join(repoRoot, '.venv', win ? 'Scripts' : 'bin', win ? 'python.exe' : 'python');
  if (!existsSync(p)) throw new Error('Python do projeto nao encontrado. Rode `pnpm setup:sumo`.');
  return p;
}

async function download(url: string, dest: string, progress?: (doneMb: number, totalMb: number) => void) {
  mkdirSync(dirname(dest), { recursive: true });
  const res = await fetch(url, { headers: { 'User-Agent': 'TrafficBetter/0.1 (+https://github.com/vitor-92/traffic-better)' } });
  if (!res.ok || !res.body) throw new JobError('IMPORT_FAILED', `download ${url}: ${res.status}`, true);
  const total = Number(res.headers.get('content-length') ?? 0);
  let done = 0;
  let lastReport = 0;
  const body = Readable.fromWeb(res.body as never);
  body.on('data', (chunk: Buffer) => {
    done += chunk.length;
    if (progress && Date.now() - lastReport > 1000) {
      lastReport = Date.now();
      progress(Math.round(done / 1e6), Math.round(total / 1e6));
    }
  });
  const tmp = `${dest}.${process.pid}.part`;
  await pipeline(body, createWriteStream(tmp));
  renameSync(tmp, dest);
}

function pointInRing(lon: number, lat: number, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function contains(f: Feature, lon: number, lat: number): { ok: boolean; area: number } {
  if (!f.geometry) return { ok: false, area: 0 };
  const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
  let area = 0;
  let ok = false;
  for (const poly of polys) {
    const [outer, ...holes] = poly;
    let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
    for (const [x, y] of outer) {
      w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y);
    }
    area += (e - w) * (n - s);
    if (pointInRing(lon, lat, outer) && !holes.some((h) => pointInRing(lon, lat, h))) ok = true;
  }
  return { ok, area };
}

/** Menor regiao da Geofabrik que contem o ponto (ex.: Itatiba -> brazil/sudeste). */
export async function pickRegion(lon: number, lat: number): Promise<{ id: string; name: string; pbfUrl: string }> {
  const key = 'geofabrik/index-v1.json';
  if (!storage.has(key) || Date.now() - statSync(storage.path(key)).mtimeMs > PBF_MAX_AGE_MS)
    await download(INDEX_URL, storage.path(key));
  const index = JSON.parse(readFileSync(storage.path(key), 'utf8')) as { features: Feature[] };
  let best: { f: Feature; area: number } | undefined;
  for (const f of index.features) {
    const c = contains(f, lon, lat);
    if (c.ok && (!best || c.area < best.area)) best = { f, area: c.area };
  }
  if (!best) throw new JobError('EMPTY_NETWORK', 'nenhum extrato OSM cobre este ponto');
  return { id: best.f.properties.id, name: best.f.properties.name, pbfUrl: best.f.properties.urls.pbf };
}

export async function fetchAreaFromPbf(lat: number, lon: number, radiusM: number, progress: Progress): Promise<OverpassJson> {
  const region = await pickRegion(lon, lat);
  const pbfKey = `pbf/${region.id.replace(/[^a-z0-9-]/gi, '_')}.osm.pbf`;
  const pbfPath = storage.path(pbfKey);
  if (!storage.has(pbfKey) || Date.now() - statSync(pbfPath).mtimeMs > PBF_MAX_AGE_MS) {
    await download(region.pbfUrl, pbfPath, (d, t) => progress(d, Math.max(t, d), `baixando mapa de ${region.name} (MB)`));
  }

  progress(0, 1, `extraindo vias de ${region.name}`);
  const all = bboxFromRadius(lat, lon, radiusM);
  const full = bboxFromRadius(lat, lon, Math.min(radiusM, FULL_DETAIL_RADIUS_M));
  const out = join(dirname(pbfPath), `extract-${process.pid}-${Date.now()}.json`);
  const script = join(repoRoot, 'apps', 'worker', 'py', 'osm_extract.py');
  const args = [
    script, pbfPath, out,
    ...[all.south, all.west, all.north, all.east, full.south, full.west, full.north, full.east].map(String),
    CAR_HIGHWAYS_FULL.join(','), CAR_HIGHWAYS_MAJOR.join(','),
  ];
  const stats = await new Promise<string>((resolve, reject) => {
    const p = spawn(python(), args, { windowsHide: true });
    let so = '';
    let se = '';
    p.stdout.on('data', (d) => (so += d));
    p.stderr.on('data', (d) => (se = (se + d).slice(-4000)));
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve(so.trim()) : reject(new Error(`osm_extract saiu com ${code}: ${se}`))));
  });
  const json = JSON.parse(readFileSync(out, 'utf8')) as OverpassJson;
  storage.putRaw('pbf/last-extract-stats.json', Buffer.from(stats));
  rmSync(out, { force: true });
  return json;
}
