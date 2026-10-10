import { spawn } from 'node:child_process';
import { sumo } from './paths';

/** Executa um binario do SUMO. Rejeita com as ultimas linhas do stderr em caso de erro. */
export function run(bin: string, args: string[], cwd: string, timeoutMs = 30 * 60_000): Promise<string> {
  return new Promise((resolve, reject) => {
    const p = spawn(bin, args, { cwd, env: sumo().env, windowsHide: true });
    let out = '';
    let err = '';
    p.stdout.on('data', (d) => (out = (out + d).slice(-20_000)));
    p.stderr.on('data', (d) => (err = (err + d).slice(-20_000)));
    const t = setTimeout(() => p.kill(), timeoutMs);
    p.on('error', (e) => {
      clearTimeout(t);
      reject(e);
    });
    p.on('close', (code) => {
      clearTimeout(t);
      if (code === 0) resolve(out + err);
      else reject(new Error(`${bin.split(/[\\/]/).pop()} saiu com ${code}: ${err.split('\n').filter((l) => /error/i.test(l)).slice(-5).join(' | ') || err.slice(-800)}`));
    });
  });
}
