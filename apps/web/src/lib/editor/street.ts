/** Selecao de "rua inteira": segmentos contiguos com o mesmo nome, com orientacao relativa. */

export type SegLike = { id: string; from: string; to: string; name?: string };

export const MAX_STREET_SEGMENTS = 300;

/**
 * Busca em largura a partir de `seedId` por segmentos que compartilham vertice e tem o mesmo
 * `name`. Retorna Map segmentId -> aligned (true se o trecho foi desenhado no mesmo sentido
 * do segmento semente). Assim "A->B na rua inteira" deixa todos os trechos no mesmo sentido,
 * mesmo quando ways vizinhas foram desenhadas ao contrario no OSM.
 * Segmento sem nome: retorna so ele.
 */
export function streetSegments(segments: SegLike[], seedId: string, limit = MAX_STREET_SEGMENTS): Map<string, boolean> {
  const out = new Map<string, boolean>();
  const seed = segments.find((s) => s.id === seedId);
  if (!seed) return out;
  out.set(seed.id, true);
  const name = seed.name?.trim();
  if (!name) return out;

  const byVertex = new Map<string, SegLike[]>();
  for (const s of segments) {
    if (s.name?.trim() !== name) continue;
    for (const v of [s.from, s.to]) {
      const list = byVertex.get(v);
      if (list) list.push(s);
      else byVertex.set(v, [s]);
    }
  }
  const byId = new Map(segments.map((s) => [s.id, s]));
  const queue = [seed.id];
  while (queue.length && out.size < limit) {
    const cur = byId.get(queue.shift()!)!;
    const aligned = out.get(cur.id)!;
    // no sentido da semente: cauda -> cabeca
    const head = aligned ? cur.to : cur.from;
    const tail = aligned ? cur.from : cur.to;
    for (const [v, isHead] of [[head, true], [tail, false]] as const) {
      for (const n of byVertex.get(v) ?? []) {
        if (out.has(n.id) || out.size >= limit) continue;
        // continua depois da cabeca: deve sair de v; antes da cauda: deve chegar em v
        const nAligned = isHead ? n.from === v : n.to === v;
        out.set(n.id, nAligned);
        queue.push(n.id);
      }
    }
  }
  return out;
}
