import type { Edge, EdgeOverrides, ProposalWarning, RoadNetwork } from '../types';
import { accessToState, effectiveEdges, normalizeOverrides } from './edges';

/** Kosaraju iterativo. Retorna componente de cada vertice (indice). */
export function scc(n: number, adj: number[][], radj: number[][]): Int32Array {
  const order: number[] = [];
  const seen = new Uint8Array(n);
  for (let s = 0; s < n; s++) {
    if (seen[s]) continue;
    const stack: [number, number][] = [[s, 0]];
    seen[s] = 1;
    while (stack.length) {
      const top = stack[stack.length - 1];
      const v = top[0];
      if (top[1] < adj[v].length) {
        const w = adj[v][top[1]++];
        if (!seen[w]) {
          seen[w] = 1;
          stack.push([w, 0]);
        }
      } else {
        order.push(v);
        stack.pop();
      }
    }
  }
  const comp = new Int32Array(n).fill(-1);
  let c = 0;
  for (let k = order.length - 1; k >= 0; k--) {
    const s = order[k];
    if (comp[s] !== -1) continue;
    const stack = [s];
    comp[s] = c;
    while (stack.length) {
      const v = stack.pop()!;
      for (const w of radj[v]) if (comp[w] === -1) {
        comp[w] = c;
        stack.push(w);
      }
    }
    c++;
  }
  return comp;
}

function graphOf(net: RoadNetwork, edges: Edge[]) {
  const idx = new Map(net.vertices.map((v, i) => [v.id, i]));
  const n = net.vertices.length;
  const adj: number[][] = Array.from({ length: n }, () => []);
  const radj: number[][] = Array.from({ length: n }, () => []);
  for (const e of edges) {
    const a = idx.get(e.from)!;
    const b = idx.get(e.to)!;
    adj[a].push(b);
    radj[b].push(a);
  }
  return { idx, n, adj, radj };
}

function reach(start: number[], adj: number[][], n: number) {
  const seen = new Uint8Array(n);
  const stack = [...start];
  for (const s of start) seen[s] = 1;
  while (stack.length) {
    const v = stack.pop()!;
    for (const w of adj[v]) if (!seen[w]) {
      seen[w] = 1;
      stack.push(w);
    }
  }
  return seen;
}

function largestComponent(comp: Int32Array) {
  const size = new Map<number, number>();
  for (const c of comp) size.set(c, (size.get(c) ?? 0) + 1);
  let best = -1;
  let bestSize = -1;
  for (const [c, s] of size) if (s > bestSize) [best, bestSize] = [c, s];
  return best;
}

export type ValidationResult = {
  warnings: ProposalWarning[];
  inaccessibleFraction: number;
  changedSegments: number;
};

export function validateProposal(net: RoadNetwork, rawOverrides: EdgeOverrides): ValidationResult {
  const { overrides, orphans } = normalizeOverrides(net, rawOverrides);
  const warnings: ProposalWarning[] = [];
  const segById = new Map(net.segments.map((s) => [s.id, s]));

  const base = graphOf(net, effectiveEdges(net, {}));
  const baseComp = scc(base.n, base.adj, base.radj);
  const c0 = largestComponent(baseComp);
  const inC0: number[] = [];
  for (let i = 0; i < base.n; i++) if (baseComp[i] === c0) inC0.push(i);

  const prop = graphOf(net, effectiveEdges(net, overrides));
  const propComp = scc(prop.n, prop.adj, prop.radj);
  // componente principal da proposta = o que contem mais vertices de C0
  const count = new Map<number, number>();
  for (const i of inC0) count.set(propComp[i], (count.get(propComp[i]) ?? 0) + 1);
  let c1 = -1;
  let best = -1;
  for (const [c, k] of count) if (k > best) [c1, best] = [c, k];
  const main = inC0.filter((i) => propComp[i] === c1);
  const lost = inC0.filter((i) => propComp[i] !== c1);

  if (lost.length) {
    const fwd = reach(main, prop.adj, prop.n); // alcancavel a partir do principal
    const bwd = reach(main, prop.radj, prop.n); // alcanca o principal
    const noExit = lost.filter((i) => fwd[i] && !bwd[i]);
    const noEntry = lost.filter((i) => !fwd[i] && bwd[i]);
    const isolated = lost.filter((i) => !fwd[i] && !bwd[i]);
    const lostIds = (l: number[]) => l.map((i) => net.vertices[i].id);
    const near = (ids: string[]) => {
      const set = new Set(ids);
      return Object.keys(overrides).filter((sid) => {
        const s = segById.get(sid)!;
        return set.has(s.from) || set.has(s.to);
      });
    };
    for (const [code, list, msg] of [
      ['no-exit', noExit, 'trechos onde o carro entra e nao consegue sair'],
      ['no-entry', noEntry, 'trechos que nenhum carro consegue alcancar'],
      ['isolated', isolated, 'trechos totalmente isolados da rede'],
    ] as const) {
      if (!list.length) continue;
      const ids = lostIds(list);
      warnings.push({
        code,
        severity: 'error',
        vertexIds: ids,
        segmentIds: near(ids),
        message: `A proposta cria ${list.length} cruzamento(s) com ${msg}.`,
      });
    }
  }

  for (const sid of orphans)
    warnings.push({
      code: 'orphan-override', severity: 'warning', segmentIds: [sid], vertexIds: [],
      message: 'Alteracao aponta para um trecho que nao existe mais na rede atual.',
    });

  for (const [sid, st] of Object.entries(overrides)) {
    const s = segById.get(sid)!;
    const label = s.name ?? 'via sem nome';
    if (s.junction === 'roundabout' || s.junction === 'circular')
      warnings.push({ code: 'roundabout-changed', severity: 'warning', segmentIds: [sid], vertexIds: [],
        message: `Rotatoria alterada (${label}).` });
    if (/^(motorway|trunk|primary)/.test(s.highway))
      warnings.push({ code: 'high-class-changed', severity: 'warning', segmentIds: [sid], vertexIds: [],
        message: `Via principal alterada (${label}): ${accessToState(s.access)} -> ${st}.` });
  }

  const changed = Object.keys(overrides).length;
  if (changed > 50)
    warnings.push({ code: 'many-changes', severity: 'warning', segmentIds: [], vertexIds: [],
      message: `${changed} trechos alterados: custo de implantacao alto.` });

  return { warnings, inaccessibleFraction: inC0.length ? lost.length / inC0.length : 0, changedSegments: changed };
}
