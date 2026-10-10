import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { gunzipSync, gzipSync } from 'node:zlib';
import { ENGINE_VERSION, parseProfileMarkdown, SCORE_VERSION, type DriverProfile, type JobKind, type JobStatus, type JobView } from '@tb/core';
import { readdirSync } from 'node:fs';

/** Unico ponto de acesso a banco e storage (ADR 0001 e 0004). */

function findRepoRoot(start: string): string {
  let dir = resolve(start);
  for (;;) {
    if (existsSync(join(dir, 'pnpm-workspace.yaml'))) return dir;
    const up = dirname(dir);
    if (up === dir) return resolve(start);
    dir = up;
  }
}

export const repoRoot = findRepoRoot(process.cwd());
export const dataDir = process.env.TB_DATA_DIR || join(repoRoot, 'data');
const storageDir = join(dataDir, 'storage');

// ---------- storage ----------

export const storage = {
  path: (key: string) => join(storageDir, ...key.split('/')),
  has: (key: string) => existsSync(storage.path(key)),
  putRaw(key: string, buf: Buffer) {
    const p = storage.path(key);
    mkdirSync(dirname(p), { recursive: true });
    const tmp = `${p}.${process.pid}.tmp`;
    writeFileSync(tmp, buf);
    renameSync(tmp, p); // escrita atomica
  },
  getRaw: (key: string) => readFileSync(storage.path(key)),
  putJson(key: string, value: unknown) {
    storage.putRaw(key, gzipSync(Buffer.from(JSON.stringify(value))));
  },
  getJson<T>(key: string): T {
    return JSON.parse(gunzipSync(storage.getRaw(key)).toString('utf8')) as T;
  },
};

export function sha256(s: string): string {
  return createHash('sha256').update(s).digest('hex');
}

export const newId = () => randomUUID().replaceAll('-', '').slice(0, 16);

// ---------- banco ----------

let db: DatabaseSync | undefined;

export function getDb(): DatabaseSync {
  if (db) return db;
  mkdirSync(dataDir, { recursive: true });
  db = new DatabaseSync(join(dataDir, 'traffic-better.sqlite'));
  // busy_timeout antes do WAL: web e worker abrem o mesmo arquivo
  db.exec('PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  migrate(db);
  return db;
}

function migrate(d: DatabaseSync) {
  d.exec(`
    CREATE TABLE IF NOT EXISTS regions (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      center_lon REAL NOT NULL,
      center_lat REAL NOT NULL,
      radius_m INTEGER NOT NULL,
      status TEXT NOT NULL,
      network_hash TEXT,
      stats_json TEXT,
      background_vph INTEGER,
      real_traffic_json TEXT,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS proposals (
      id TEXT PRIMARY KEY,
      region_id TEXT NOT NULL REFERENCES regions(id),
      name TEXT NOT NULL,
      author TEXT NOT NULL,
      description TEXT,
      overrides_json TEXT NOT NULL,
      overrides_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS proposals_region ON proposals(region_id);
    CREATE TABLE IF NOT EXISTS simulations (
      id TEXT PRIMARY KEY,
      region_id TEXT NOT NULL REFERENCES regions(id),
      proposal_id TEXT NOT NULL REFERENCES proposals(id),
      request_json TEXT NOT NULL,
      status TEXT NOT NULL,
      official INTEGER NOT NULL DEFAULT 0,
      score REAL,
      ci_low REAL,
      ci_high REAL,
      significant INTEGER,
      score_version INTEGER,
      engine_version TEXT,
      outcome_key TEXT,
      job_id TEXT,
      created_at TEXT NOT NULL,
      finished_at TEXT
    );
    CREATE INDEX IF NOT EXISTS sims_ranking ON simulations(region_id, official, status, score DESC);
    CREATE TABLE IF NOT EXISTS jobs (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL,
      status TEXT NOT NULL,
      input_json TEXT NOT NULL,
      progress_done INTEGER NOT NULL DEFAULT 0,
      progress_total INTEGER NOT NULL DEFAULT 0,
      progress_label TEXT NOT NULL DEFAULT '',
      attempts INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 3,
      lease_owner TEXT,
      lease_until INTEGER,
      error_code TEXT,
      error_message TEXT,
      result_ref TEXT,
      created_at TEXT NOT NULL,
      started_at TEXT,
      finished_at TEXT
    );
    CREATE INDEX IF NOT EXISTS jobs_pick ON jobs(status, kind, created_at);
  `);
  // migracoes aditivas
  const cols = (t: string) => (d.prepare(`PRAGMA table_info(${t})`).all() as { name: string }[]).map((c) => c.name);
  if (!cols('regions').includes('import_job_id')) {
    try {
      d.exec('ALTER TABLE regions ADD COLUMN import_job_id TEXT');
    } catch (e) {
      if (!/duplicate column/i.test(String(e))) throw e; // outro processo migrou primeiro
    }
  }
}

const now = () => new Date().toISOString();

/** Varias escritas atomicas (web e worker abrem o mesmo arquivo). Nao aninhar. */
export function transaction<T>(fn: () => T): T {
  const d = getDb();
  d.exec('BEGIN IMMEDIATE');
  try {
    const out = fn();
    d.exec('COMMIT');
    return out;
  } catch (e) {
    d.exec('ROLLBACK');
    throw e;
  }
}

// ---------- regioes ----------

export type RegionRow = {
  id: string;
  name: string;
  centerLon: number;
  centerLat: number;
  radiusM: number;
  status: 'importing' | 'ready' | 'failed';
  networkHash: string | null;
  stats: { vertices: number; segments: number; km: number; restrictions: number; osmSnapshot: string } | null;
  backgroundVph: number | null;
  realTraffic: unknown | null;
  importJobId: string | null;
  createdAt: string;
};

const mapRegion = (r: Record<string, unknown>): RegionRow => ({
  id: r.id as string,
  name: r.name as string,
  centerLon: r.center_lon as number,
  centerLat: r.center_lat as number,
  radiusM: r.radius_m as number,
  status: r.status as RegionRow['status'],
  networkHash: (r.network_hash as string) ?? null,
  stats: r.stats_json ? JSON.parse(r.stats_json as string) : null,
  backgroundVph: (r.background_vph as number) ?? null,
  realTraffic: r.real_traffic_json ? JSON.parse(r.real_traffic_json as string) : null,
  importJobId: (r.import_job_id as string) ?? null,
  createdAt: r.created_at as string,
});

export const regions = {
  create(input: { name: string; center: [number, number]; radiusM: number }): RegionRow {
    const id = newId();
    getDb()
      .prepare(
        'INSERT INTO regions (id, name, center_lon, center_lat, radius_m, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      )
      .run(id, input.name, input.center[0], input.center[1], input.radiusM, 'importing', now());
    return regions.get(id)!;
  },
  get(id: string): RegionRow | undefined {
    const r = getDb().prepare('SELECT * FROM regions WHERE id = ?').get(id);
    return r ? mapRegion(r as Record<string, unknown>) : undefined;
  },
  list(): RegionRow[] {
    return getDb().prepare('SELECT * FROM regions ORDER BY created_at DESC LIMIT 100').all().map((r) => mapRegion(r as Record<string, unknown>));
  },
  markReady(id: string, networkHash: string, stats: RegionRow['stats'], backgroundVph: number, realTraffic: unknown) {
    getDb()
      .prepare(
        "UPDATE regions SET status = 'ready', network_hash = ?, stats_json = ?, background_vph = ?, real_traffic_json = ? WHERE id = ?",
      )
      .run(networkHash, JSON.stringify(stats), backgroundVph, JSON.stringify(realTraffic), id);
  },
  attachImportJob(id: string, jobId: string) {
    getDb().prepare('UPDATE regions SET import_job_id = ? WHERE id = ?').run(jobId, id);
  },
  setBackgroundVph(id: string, vph: number) {
    getDb().prepare('UPDATE regions SET background_vph = ? WHERE id = ?').run(vph, id);
  },
  markFailed(id: string) {
    getDb().prepare("UPDATE regions SET status = 'failed' WHERE id = ?").run(id);
  },
};

// ---------- propostas ----------

export type ProposalRow = {
  id: string;
  regionId: string;
  name: string;
  author: string;
  description: string | null;
  overrides: Record<string, string>;
  overridesHash: string;
  createdAt: string;
};

const mapProposal = (r: Record<string, unknown>): ProposalRow => ({
  id: r.id as string,
  regionId: r.region_id as string,
  name: r.name as string,
  author: r.author as string,
  description: (r.description as string) ?? null,
  overrides: JSON.parse(r.overrides_json as string),
  overridesHash: r.overrides_hash as string,
  createdAt: r.created_at as string,
});

export const proposals = {
  create(p: { regionId: string; name: string; author: string; description?: string; overrides: Record<string, string> }) {
    const id = newId();
    const json = JSON.stringify(Object.fromEntries(Object.entries(p.overrides).sort(([a], [b]) => (a < b ? -1 : 1))));
    getDb()
      .prepare(
        'INSERT INTO proposals (id, region_id, name, author, description, overrides_json, overrides_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      )
      .run(id, p.regionId, p.name, p.author, p.description ?? null, json, sha256(json), now());
    return proposals.get(id)!;
  },
  get(id: string): ProposalRow | undefined {
    const r = getDb().prepare('SELECT * FROM proposals WHERE id = ?').get(id);
    return r ? mapProposal(r as Record<string, unknown>) : undefined;
  },
};

// ---------- simulacoes ----------

export type SimulationRow = {
  id: string;
  regionId: string;
  proposalId: string;
  request: unknown;
  status: JobStatus;
  official: boolean;
  score: number | null;
  ciLow: number | null;
  ciHigh: number | null;
  significant: boolean | null;
  scoreVersion: number | null;
  engineVersion: string | null;
  outcomeKey: string | null;
  jobId: string | null;
  createdAt: string;
  finishedAt: string | null;
};

const mapSim = (r: Record<string, unknown>): SimulationRow => ({
  id: r.id as string,
  regionId: r.region_id as string,
  proposalId: r.proposal_id as string,
  request: JSON.parse(r.request_json as string),
  status: r.status as JobStatus,
  official: !!r.official,
  score: (r.score as number) ?? null,
  ciLow: (r.ci_low as number) ?? null,
  ciHigh: (r.ci_high as number) ?? null,
  significant: r.significant == null ? null : !!r.significant,
  scoreVersion: (r.score_version as number) ?? null,
  engineVersion: (r.engine_version as string) ?? null,
  outcomeKey: (r.outcome_key as string) ?? null,
  jobId: (r.job_id as string) ?? null,
  createdAt: r.created_at as string,
  finishedAt: (r.finished_at as string) ?? null,
});

export const simulations = {
  create(s: { regionId: string; proposalId: string; request: unknown }) {
    const id = newId();
    getDb()
      .prepare('INSERT INTO simulations (id, region_id, proposal_id, request_json, status, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, s.regionId, s.proposalId, JSON.stringify(s.request), 'queued', now());
    return simulations.get(id)!;
  },
  attachJob(id: string, jobId: string) {
    getDb().prepare('UPDATE simulations SET job_id = ? WHERE id = ?').run(jobId, id);
  },
  get(id: string): SimulationRow | undefined {
    const r = getDb().prepare('SELECT * FROM simulations WHERE id = ?').get(id);
    return r ? mapSim(r as Record<string, unknown>) : undefined;
  },
  setStatus(id: string, status: JobStatus) {
    getDb().prepare('UPDATE simulations SET status = ? WHERE id = ?').run(status, id);
  },
  complete(
    id: string,
    r: { official: boolean; score: number; ciLow: number; ciHigh: number; significant: boolean; scoreVersion: number; engineVersion: string; outcomeKey: string },
  ) {
    getDb()
      .prepare(
        `UPDATE simulations SET status = 'succeeded', official = ?, score = ?, ci_low = ?, ci_high = ?, significant = ?,
         score_version = ?, engine_version = ?, outcome_key = ?, finished_at = ? WHERE id = ?`,
      )
      .run(r.official ? 1 : 0, r.score, r.ciLow, r.ciHigh, r.significant ? 1 : 0, r.scoreVersion, r.engineVersion, r.outcomeKey, now(), id);
  },
  listByRegion(regionId: string): (SimulationRow & { proposalName: string; author: string })[] {
    return getDb()
      .prepare(
        `SELECT s.*, p.name AS proposal_name, p.author AS author FROM simulations s JOIN proposals p ON p.id = s.proposal_id
         WHERE s.region_id = ? ORDER BY s.created_at DESC LIMIT 100`,
      )
      .all(regionId)
      .map((r) => ({ ...mapSim(r as Record<string, unknown>), proposalName: (r as any).proposal_name, author: (r as any).author }));
  },
  /**
   * Ranking: rodadas oficiais concluidas na versao ATUAL de score e motor.
   * Por proposta (overrides_hash) vale a rodada mais recente, nunca a melhor (evita escolher a seed sortuda).
   */
  ranking(regionId: string, versions = { scoreVersion: SCORE_VERSION, engineVersion: ENGINE_VERSION }) {
    return getDb()
      .prepare(
        `SELECT s.id AS simulation_id, s.score, s.ci_low, s.ci_high, s.significant, s.score_version, s.engine_version,
                s.finished_at, p.id AS proposal_id, p.name, p.author, p.overrides_hash
         FROM simulations s JOIN proposals p ON p.id = s.proposal_id
         WHERE s.region_id = ? AND s.official = 1 AND s.status = 'succeeded'
           AND s.score_version = ? AND s.engine_version = ?
         ORDER BY s.finished_at DESC, s.rowid DESC`,
      )
      .all(regionId, versions.scoreVersion, versions.engineVersion)
      .map((r: any) => ({
        simulationId: r.simulation_id as string,
        proposalId: r.proposal_id as string,
        name: r.name as string,
        author: r.author as string,
        overridesHash: r.overrides_hash as string,
        score: r.score as number,
        ciLow: r.ci_low as number,
        ciHigh: r.ci_high as number,
        significant: !!r.significant,
        scoreVersion: r.score_version as number,
        engineVersion: r.engine_version as string,
        finishedAt: r.finished_at as string,
      }))
      .filter((row, i, all) => all.findIndex((x) => x.overridesHash === row.overridesHash) === i)
      .sort((a, b) => b.score - a.score || (a.finishedAt < b.finishedAt ? -1 : 1));
  },
};

// ---------- jobs (fila com lease) ----------

const LEASE_MS = 2 * 60_000;

const mapJob = (r: Record<string, unknown>): JobView & { input: unknown; attempts: number; maxAttempts: number } => ({
  id: r.id as string,
  kind: r.kind as JobKind,
  status: r.status as JobStatus,
  progressDone: r.progress_done as number,
  progressTotal: r.progress_total as number,
  progressLabel: r.progress_label as string,
  error: r.error_code ? { code: r.error_code as string, message: r.error_message as string } : undefined,
  resultRef: (r.result_ref as string) ?? undefined,
  input: JSON.parse(r.input_json as string),
  attempts: r.attempts as number,
  maxAttempts: r.max_attempts as number,
});

export type JobRow = ReturnType<typeof mapJob>;

export const jobs = {
  enqueue(kind: JobKind, input: unknown, resultRef?: string): JobRow {
    const id = newId();
    // import depende de servico externo (Overpass): mais tentativas; o cache por tile preserva o progresso
    const maxAttempts = kind === 'import' ? 5 : 2;
    getDb()
      .prepare('INSERT INTO jobs (id, kind, status, input_json, result_ref, max_attempts, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(id, kind, 'queued', JSON.stringify(input), resultRef ?? null, maxAttempts, now());
    return jobs.get(id)!;
  },
  get(id: string): JobRow | undefined {
    const r = getDb().prepare('SELECT * FROM jobs WHERE id = ?').get(id);
    return r ? mapJob(r as Record<string, unknown>) : undefined;
  },
  /** Pega o proximo job livre (ou com lease expirado). Atomico: BEGIN IMMEDIATE. */
  claim(workerId: string, kinds: JobKind[]): JobRow | undefined {
    const d = getDb();
    d.exec('BEGIN IMMEDIATE');
    try {
      // job que derrubou o worker (lease expirado sem tentativas restantes) nao volta mais
      d.prepare(
        `UPDATE jobs SET status = 'failed', error_code = 'WORKER_CRASHED', error_message = 'worker caiu durante o job',
         finished_at = ? WHERE status = 'running' AND lease_until < ? AND attempts >= max_attempts`,
      ).run(now(), Date.now());
      const marks = kinds.map(() => '?').join(',');
      const r = d
        .prepare(
          `SELECT id FROM jobs WHERE kind IN (${marks})
           AND ((status = 'queued' AND (lease_until IS NULL OR lease_until < ?)) OR (status = 'running' AND lease_until < ?))
           ORDER BY created_at LIMIT 1`,
        )
        .get(...kinds, Date.now(), Date.now()) as { id: string } | undefined;
      if (!r) {
        d.exec('COMMIT');
        return undefined;
      }
      d.prepare(
        `UPDATE jobs SET status = 'running', lease_owner = ?, lease_until = ?, attempts = attempts + 1,
         started_at = coalesce(started_at, ?) WHERE id = ?`,
      ).run(workerId, Date.now() + LEASE_MS, now(), r.id);
      d.exec('COMMIT');
      return jobs.get(r.id);
    } catch (e) {
      d.exec('ROLLBACK');
      throw e;
    }
  },
  /** Heartbeat + progresso. Retorna false se o lease foi perdido. */
  progress(id: string, workerId: string, done: number, total: number, label: string): boolean {
    const res = getDb()
      .prepare(
        `UPDATE jobs SET progress_done = ?, progress_total = ?, progress_label = ?, lease_until = ?
         WHERE id = ? AND lease_owner = ? AND status = 'running'`,
      )
      .run(done, total, label, Date.now() + LEASE_MS, id, workerId);
    return Number(res.changes) > 0;
  },
  succeed(id: string, workerId: string, resultRef: string) {
    getDb()
      .prepare(
        `UPDATE jobs SET status = 'succeeded', result_ref = ?, finished_at = ?, progress_done = progress_total
         WHERE id = ? AND lease_owner = ?`,
      )
      .run(resultRef, now(), id, workerId);
  },
  /** Falha recuperavel volta para a fila com espera exponencial (30 s, 60 s, 120 s...). */
  /** Retorna true se o job ficou definitivamente falho (e este worker ainda era o dono). */
  fail(id: string, workerId: string, code: string, message: string, retry: boolean) {
    const j = jobs.get(id);
    const again = retry && j && j.attempts < j.maxAttempts;
    const notBefore = again ? Date.now() + 30_000 * 2 ** Math.max(0, j!.attempts - 1) : null;
    const res = getDb()
      .prepare(
        `UPDATE jobs SET status = ?, error_code = ?, error_message = ?, lease_owner = NULL, lease_until = ?,
         finished_at = ? WHERE id = ? AND lease_owner = ?`,
      )
      .run(again ? 'queued' : 'failed', code, message, notBefore, again ? null : now(), id, workerId);
    return Number(res.changes) > 0 && !again;
  },
  activeCount(kind: JobKind): number {
    const r = getDb()
      .prepare("SELECT count(*) AS n FROM jobs WHERE kind = ? AND status IN ('queued', 'running')")
      .get(kind) as { n: number };
    return r.n;
  },
};

// ---------- perfis de motorista ----------

let profilesCache: DriverProfile[] | undefined;

/** Le e valida profiles/*.md. Perfil invalido derruba a carga com erro claro (nunca default silencioso). */
export function loadProfiles(): DriverProfile[] {
  if (profilesCache) return profilesCache;
  const dir = join(repoRoot, 'profiles');
  profilesCache = readdirSync(dir)
    .filter((f) => f.endsWith('.md') && f !== 'README.md')
    .sort()
    .map((f) => parseProfileMarkdown(readFileSync(join(dir, f), 'utf8'), f));
  const sum = profilesCache.reduce((a, p) => a + p.defaultShare, 0);
  if (Math.abs(sum - 100) > 0.5) throw new Error(`profiles: defaultShare soma ${sum}, deve somar 100`);
  return profilesCache;
}
