# Validacao de proposta

## Conectividade (erro)

1. Rede original: calcular componentes fortemente conexos (Tarjan ou Kosaraju iterativo, sem recursao para grafos grandes). `C0` = maior componente.
2. Proposta: grafo efetivo -> componentes. `C1` = componente que contem a maior parte dos vertices de `C0`.
3. Erro `isolated-vertices`: vertices que estavam em `C0` e nao estao em `C1`. Separar em:
   - `no-exit`: alcancavel a partir de `C1`, mas nao volta (carro entra e fica preso).
   - `no-entry`: alcanca `C1`, mas nao e alcancado (carro nao chega).
4. Retornar a lista de vertices e os segmentos alterados mais proximos (provavel causa) para o mapa destacar.

Vertices fora de `C0` ja na rede original (borda do recorte, dado OSM ruim) nao geram erro; geram flag de dado.

```ts
// Kosaraju iterativo: adjacencia e reversa em arrays de indices
export function scc(n: number, adj: number[][], radj: number[][]): Int32Array {
  const order: number[] = [];
  const seen = new Uint8Array(n);
  for (let s = 0; s < n; s++) {
    if (seen[s]) continue;
    const stack: [number, number][] = [[s, 0]];
    seen[s] = 1;
    while (stack.length) {
      const top = stack[stack.length - 1];
      const [v, i] = top;
      if (i < adj[v].length) {
        top[1]++;
        const w = adj[v][i];
        if (!seen[w]) { seen[w] = 1; stack.push([w, 0]); }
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
      for (const w of radj[v]) if (comp[w] === -1) { comp[w] = c; stack.push(w); }
    }
    c++;
  }
  return comp;
}
```

## Avisos

| Codigo | Regra |
|--------|-------|
| `new-dead-end` | Vertice que tinha saida para 2+ segmentos e agora tem 1 so (exceto pontas originais). |
| `oneway-conflict` | Duas maos unicas alteradas se encontram de frente (ambas chegam no mesmo vertice e nada sai). |
| `roundabout-reversed` | Segmento com `junction=roundabout` alterado. |
| `high-class-changed` | `motorway`, `trunk` ou `primary` alterado. Pedir confirmacao. |
| `restriction-broken` | Restricao `only_*` aponta para aresta que deixou de existir. |
| `many-changes` | Mais de 50 segmentos alterados (custo de implantacao alto). |
| `orphan-override` | Override de segmento ausente na rede atual. |

Cada aviso: `{ code, severity: 'error' | 'warning', segmentIds, vertexIds, message }`. Mensagens em portugues, com nome da rua quando houver.
