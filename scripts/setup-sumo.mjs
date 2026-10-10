// Cria .venv e instala os binarios do SUMO (ADR 0002). Multiplataforma.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const venv = join(root, '.venv');
const win = process.platform === 'win32';
const py = join(venv, win ? 'Scripts' : 'bin', win ? 'python.exe' : 'python');
const sys = win ? 'python' : 'python3';

if (!existsSync(py)) execFileSync(sys, ['-m', 'venv', venv], { stdio: 'inherit' });
execFileSync(py, ['-m', 'pip', 'install', '--quiet', 'eclipse-sumo==1.28.0', 'osmium==4.3.1'], { stdio: 'inherit' });
console.log('SUMO e pyosmium instalados em', venv);
