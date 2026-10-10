---
name: tb-osm-import
description: Importacao de dados viarios do OpenStreetMap para o Traffic Better. Cobre Overpass API, divisao em tiles, cache, retry, interpretacao de oneway/acesso/velocidade/faixas, montagem do grafo (vertices, segmentos, arestas dirigidas) e restricoes de conversao. Use quando o trabalho envolver Overpass, OSM, .osm.pbf, tags highway/oneway/maxspeed/lanes/junction, sentido de vias errado no dado, area grande (raio de 10 km) que falha, ou formato do RoadNetwork.
---

# TB OSM Import

Dono de transformar OSM em `RoadNetwork`. Mapa e simulador **so consomem** o que esta skill gera; regra de sentido nunca e reimplementada em outro lugar.

## Pipeline

1. Area do usuario (poligono ou centro + raio) -> tiles z13 que cobrem a bbox.
2. Para cada tile: cache hit ou Overpass (fila com concorrencia 2, backoff em `429`/`504`, subdividir em z14 se o tile estourar). Ver [tiling.md](references/tiling.md).
3. Merge de todos os tiles com dedupe por id de way, node e relation.
4. Recorte pelo poligono: ways que cruzam a borda entram inteiras.
5. Interpretar tags de cada way (`carAccess`, velocidade, faixas). Ver [tagging.md](references/tagging.md).
6. Montar grafo **uma vez, sobre o merge**: vertices, segmentos, restricoes. Ver [graph.md](references/graph.md).
7. Validar (invariantes abaixo), serializar, gravar com `osmSnapshot`, `filterVersion` e hash.

## Uso tipico (dentro do job de import)

```ts
const bbox = bboxFromRadius(-23.006, -46.839, 10_000);   // centro de Itatiba, raio 10 km
const tiles = tilesForBBox(bbox).filter((t) => intersects(tileToBBox(t), polygon)); // ~25-36 tiles z13
const osm = await importArea(tiles, (done, total) => job.progress(done, total, 'blocos OSM'));
const network = buildNetwork(clipToPolygon(osm, polygon), { osmSnapshot, filterVersion: 'car-v1' });
assertInvariants(network);
await storage.put(`networks/${network.hash}.json.gz`, gzip(network));
```

## Regras inegociaveis

- Coordenadas sempre `[lon, lat]` depois do parse. Converter num unico lugar.
- Sentido "forward" = ordem do array `nodes` da way.
- Precedencia: tag explicita > sentido implicito (`junction=roundabout|circular`, `highway=motorway`) > mao dupla.
- `oneway=-1` vira aresta com geometria **invertida**. Arestas sempre guardam geometria no sentido de trafego.
- Grafo montado depois do merge. Nunca por tile.
- Segmento = trecho entre vertices. Nunca editar ou simular a way inteira.
- IDs estaveis derivados de ids OSM (glossario do `tb-orchestrator`). Nunca indice de array.
- Dado faltando vira default **com flag** (`speed-estimated`, `lanes-estimated`, `link-without-oneway`), nunca silencioso.
- Importar `type=restriction` e nodes de controle (`traffic_signals`, `stop`, `give_way`).
- Overpass so a partir do worker, com User-Agent do projeto. Nunca do navegador. Nunca dentro de Vercel Function.

## Invariantes a validar antes de gravar

- [ ] Todo segmento tem 2+ coordenadas e `lengthM > 0`.
- [ ] Todo `from`/`to` de segmento existe em `vertices`.
- [ ] Todo segmento tem pelo menos um sentido trafegavel (senao nao entra no grafo).
- [ ] Nenhum id duplicado.
- [ ] Restricoes apontam para segmentos que existem e compartilham o vertice `via`.

## Limites do MVP

Raio maximo 10 km. Detalhe completo (ate `residential`) nos 3 km centrais; de 3 a 10 km so `tertiary` para cima. Maximo de 40 tiles z13 por import.

## Fontes (ADR 0008)

- Overpass por tiles (`apps/worker/src/overpass.ts`): padrao quando alguma instancia responde.
- Extrato Geofabrik + pyosmium (`apps/worker/src/pbf.ts`, `apps/worker/py/osm_extract.py`): fallback automatico, mesmo formato de saida da Overpass. `TB_OSM_SOURCE=auto|overpass|pbf`.
- Mudou filtro de highway: atualizar `CAR_HIGHWAYS_*` (o extrator recebe as listas por argumento) e `FILTER_VERSION`.

## Saida

`RoadNetwork` no formato de [graph.md](references/graph.md). Mudou o formato: versionar (`version`) e avisar `tb-backend` (contrato) e `tb-simulation`.

## Testes obrigatorios

Tabela de casos de `carAccess` e golden test da fixture de Itatiba (ver `tb-qa`).
