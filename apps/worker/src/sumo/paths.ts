import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot } from '@tb/db';

const exe = process.platform === 'win32' ? '.exe' : '';

function findSumoHome(): string {
  if (process.env.SUMO_BIN) return join(process.env.SUMO_BIN, '..');
  const venv = join(repoRoot, '.venv');
  const candidates = [join(venv, 'Lib', 'site-packages', 'sumo')];
  const lib = join(venv, 'lib');
  if (existsSync(lib)) for (const py of readdirSync(lib)) candidates.push(join(lib, py, 'site-packages', 'sumo'));
  for (const c of candidates) if (existsSync(join(c, 'bin', `sumo${exe}`))) return c;
  if (process.env.SUMO_HOME) return process.env.SUMO_HOME;
  throw new Error('SUMO nao encontrado. Rode `pnpm setup:sumo` ou defina SUMO_BIN.');
}

let home: string | undefined;

export function sumo() {
  home ??= findSumoHome();
  return {
    home,
    sumo: join(home, 'bin', `sumo${exe}`),
    netconvert: join(home, 'bin', `netconvert${exe}`),
    env: { ...process.env, SUMO_HOME: home },
  };
}

export { ENGINE_VERSION } from '@tb/core';
