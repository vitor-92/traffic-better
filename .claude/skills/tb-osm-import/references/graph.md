# Montagem do grafo e formato do RoadNetwork

## Algoritmo

1. Contar, para cada node, quantas ways o usam (apos merge e filtro).
2. Node vira **vertice** se: ponta de alguma way, usado por 2+ ways, ou node de controle (`traffic_signals`, `stop`, `give_way`).
3. Para cada way, percorrer `nodes` e cortar em cada vertice -> segmentos `(fromNode, toNode, coords)` na ordem da way.
4. Way fechada (rotatoria): o primeiro node e vertice; o corte normal ja gera os segmentos do ciclo.
5. Aplicar `carAccess`, velocidade e faixas da way a cada segmento. Descartar segmento sem nenhum sentido trafegavel.
6. Calcular `lengthM` (haversine somado).
7. Restricoes: para cada relation `type=restriction` com `from` way, `via` node, `to` way: achar o segmento da way `from` que toca o vertice `via` e o segmento da way `to` que toca o mesmo vertice. `via` como way (raro) -> guardar com flag `via-way` e ignorar no MVP.
8. Arestas nao sao persistidas: derivadas dos segmentos (`:f` se forward, `:b` se backward, com coords invertidas).

## Formato (version 1)

```json
{
  "version": 1,
  "osmSnapshot": "2026-10-01",
  "filterVersion": "car-v1",
  "bbox": [-46.9, -23.1, -46.7, -22.9],
  "vertices": [
    { "id": "n123", "lon": -46.84, "lat": -23.0, "control": "traffic_signals" }
  ],
  "segments": [
    {
      "id": "seg:456:123:789",
      "wayId": 456,
      "from": "n123",
      "to": "n789",
      "geometry": [[-46.84, -23.0], [-46.8395, -23.0004]],
      "lengthM": 58.2,
      "highway": "residential",
      "name": "Rua Exemplo",
      "maxspeedKmh": { "forward": 30, "backward": 30 },
      "lanes": { "forward": 1, "backward": 1 },
      "access": { "forward": true, "backward": true },
      "flags": ["speed-estimated", "lanes-estimated"]
    }
  ],
  "restrictions": [
    { "id": "r999", "kind": "no_left_turn", "fromSegment": "seg:1:2:3", "via": "n3", "toSegment": "seg:4:3:5" }
  ]
}
```

- `control`: `traffic_signals | stop | give_way | none`.
- `kind`: `no_*` (proibicao) ou `only_*` (obrigacao) como no OSM.
- Coordenadas com 6 casas decimais.
- Serializar comprimido (gzip/brotli). Gravar hash do conteudo (`networkHash`): e a identidade da rede para simulacao e ranking.

## Arestas derivadas

```ts
export function edgesOf(seg: Segment, access = seg.access) {
  const out = [];
  if (access.forward) out.push({ id: `${seg.id}:f`, from: seg.from, to: seg.to, geometry: seg.geometry, dir: 'f' });
  if (access.backward) out.push({ id: `${seg.id}:b`, from: seg.to, to: seg.from, geometry: [...seg.geometry].reverse(), dir: 'b' });
  return out;
}
```

O editor passa `access` do override; mapa e simulador usam a mesma funcao.
