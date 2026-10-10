import type { EdgeOverrides, OverrideState } from '@tb/core';

/** Logica pura de edicao (tb-proposal-editor): comandos reversiveis sobre os overrides. */

export type Change = { segmentId: string; before?: OverrideState; after?: OverrideState };
export type Command = { label: string; changes: Change[] };

/**
 * Monta o comando que leva cada segmento ao estado desejado.
 * `target` undefined = restaurar original. Override igual ao original vira remocao (sem no-op).
 * Segmentos que ja estao no estado desejado ficam fora do comando.
 */
export function buildCommand(
  overrides: EdgeOverrides,
  targets: Record<string, OverrideState | undefined>,
  originals: Record<string, OverrideState>,
  label: string,
): Command | null {
  const changes: Change[] = [];
  for (const [segmentId, target] of Object.entries(targets)) {
    const before = overrides[segmentId];
    const after = target === undefined || target === originals[segmentId] ? undefined : target;
    if (before === after) continue;
    changes.push({ segmentId, before, after });
  }
  return changes.length ? { label, changes } : null;
}

function put(o: EdgeOverrides, id: string, s: OverrideState | undefined) {
  if (s === undefined) delete o[id];
  else o[id] = s;
}

export function applyCommand(overrides: EdgeOverrides, cmd: Command): EdgeOverrides {
  const next = { ...overrides };
  for (const c of cmd.changes) put(next, c.segmentId, c.after);
  return next;
}

export function revertCommand(overrides: EdgeOverrides, cmd: Command): EdgeOverrides {
  const next = { ...overrides };
  for (const c of cmd.changes) put(next, c.segmentId, c.before);
  return next;
}

/** Estado relativo ao sentido do segmento semente: se o trecho esta desenhado ao contrario, troca. */
export function orient(state: OverrideState, aligned: boolean): OverrideState {
  if (aligned) return state;
  if (state === 'forward') return 'backward';
  if (state === 'backward') return 'forward';
  return state;
}

export type History = { overrides: EdgeOverrides; undo: Command[]; redo: Command[] };

export const MAX_HISTORY = 200;

export function execute(h: History, cmd: Command | null): History {
  if (!cmd) return h;
  return { overrides: applyCommand(h.overrides, cmd), undo: [...h.undo, cmd].slice(-MAX_HISTORY), redo: [] };
}

export function undo(h: History): History {
  const cmd = h.undo[h.undo.length - 1];
  if (!cmd) return h;
  return { overrides: revertCommand(h.overrides, cmd), undo: h.undo.slice(0, -1), redo: [...h.redo, cmd] };
}

export function redo(h: History): History {
  const cmd = h.redo[h.redo.length - 1];
  if (!cmd) return h;
  return { overrides: applyCommand(h.overrides, cmd), undo: [...h.undo, cmd], redo: h.redo.slice(0, -1) };
}
