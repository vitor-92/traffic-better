# Traffic Better - Revisao Geral e Melhorias

Data da revisao: 2026-10-09.

Este documento cobre:

1. Solucao para o problema de interpretar e desenhar o sentido das vias no mapa.
2. Solucao para carregar areas grandes (ex.: raio de 10 km) sem estourar a Overpass API.
3. Revisao do projeto inteiro com todas as melhorias identificadas: produto, arquitetura, dados, simulacao, infra, qualidade, seguranca e processo.

Estado atual do repositorio: so existem `docs/planejamento.md`, `tasks/` e a configuracao de agentes do OpenCode. Nao ha codigo versionado (nem no `origin/main`). As causas descritas nas secoes 1 e 2 sao as mais provaveis para os sintomas relatados, e os trechos de codigo sao referencia de implementacao. Se existir codigo fora do repositorio, ele deve ser commitado para poder ser revisado.

Legenda de prioridade:

- **P0**: bloqueia o MVP ou causa bug/limite estrutural. Fazer agora.
- **P1**: importante para o MVP ficar confiavel.
- **P2**: evolucao pos-MVP.

---

## 1. Sentido das vias: interpretar e desenhar no mapa

### 1.1 Causas mais provaveis do problema

Checklist do que costuma quebrar nesse fluxo (em ordem de frequencia):

| # | Sintoma | Causa | Correcao |
|---|---------|-------|----------|
| 1 | Setas perpendiculares ou apontando para o lado errado | Icone desenhado apontando para cima. No `symbol-placement: line` o eixo X do icone e alinhado ao sentido da linha | Desenhar a seta apontando para a **direita** (+X) |
| 2 | Metade das setas invertidas | Usar texto (`→`, `▶`) como seta. `text-keep-upright` e `true` por padrao e vira o glifo para ficar "legivel" | Usar `icon-image` (`icon-keep-upright` ja e `false`) ou setar `text-keep-upright: false` |
| 3 | Vias com `oneway=-1` desenhadas ao contrario | O sentido de uma `way` OSM e a ordem do array `nodes`. `oneway=-1` significa contra essa ordem | Normalizar: inverter as coordenadas da aresta quando o sentido for `backward` |
| 4 | Rotatorias e rodovias aparecem como mao dupla | Sentido implicito: `junction=roundabout` e `highway=motorway` sao mao unica mesmo sem tag `oneway` | Aplicar regras implicitas (secao 1.2) |
| 5 | Linhas no lugar errado / no oceano | Overpass devolve `{lat, lon}`; GeoJSON/MapLibre esperam `[lon, lat]` | Converter sempre para `[lon, lat]` num unico ponto do codigo |
| 6 | Setas somem depois de trocar estilo do mapa | `map.setStyle()` apaga imagens e camadas customizadas | Readicionar imagem e camadas no evento `style.load` |
| 7 | Clicar numa via altera um trecho enorme | Editar a `way` OSM inteira. Uma `way` pode atravessar varios cruzamentos | Quebrar as `ways` em segmentos entre cruzamentos (secao 1.3) |
| 8 | Mao dupla nao permite editar cada sentido | Mao dupla desenhada como uma linha so | Desenhar uma aresta por sentido, deslocada para a direita (secao 1.4) |
| 9 | Setas sobrepostas ou faltando | Colisao de simbolos | `icon-allow-overlap: true`, `icon-ignore-placement: true` e `minzoom` alto (15+) |
| 10 | Vias de pedestre/ciclovia aparecem como ruas | Filtro de `highway` amplo demais | Filtrar so tipos para carro (secao 2.4) |

### 1.2 Regras de interpretacao do sentido (para carros)

Ordem de precedencia:

1. Acesso: `motor_vehicle` > `vehicle` > `access`. Valor `no` remove a via do grafo de carros. `private`/`destination` mantem a via com flag (penalidade de rota, so destino local).
2. Tag explicita: `oneway:motor_vehicle` > `oneway:vehicle` > `oneway`.
   - `yes`, `true`, `1` -> so sentido da ordem dos nodes (`forward`).
   - `-1`, `reverse` -> so sentido contrario (`backward`).
   - `no`, `false`, `0` -> mao dupla.
   - `reversible`, `alternating` -> mao dupla com flag (sentido varia por horario; tratar no simulador depois). `oneway:conditional` tambem cai aqui.
3. Sentido implicito (sem tag explicita): `junction=roundabout`, `junction=circular`, `highway=motorway` -> `forward`. `*_link` geralmente vem tagueado; se nao vier, tratar como mao dupla e marcar como "dado suspeito".
4. Restricao por sentido: `motor_vehicle:forward=no`, `vehicle:backward=no` etc. removem o sentido correspondente.
5. Ignorar para carros: `oneway:bicycle`, `oneway:psv`, `oneway:bus` (sao excecoes de outros modais).

Referencia de implementacao (TypeScript, mas a mesma logica deve existir num lugar so, ver 3.2):

```ts
export type Tags = Record<string, string | undefined>;
export type CarAccess = { forward: boolean; backward: boolean; flags: string[] };

const YES = new Set(['yes', 'true', '1']);
const REVERSE = new Set(['-1', 'reverse']);
const NO = new Set(['no', 'false', '0']);

function norm(v?: string) {
  return v?.trim().toLowerCase();
}

export function carAccess(tags: Tags): CarAccess {
  const flags: string[] = [];

  const access = norm(tags.motor_vehicle ?? tags.vehicle ?? tags.access);
  if (access === 'no') return { forward: false, backward: false, flags };
  if (access === 'private' || access === 'destination') flags.push('restricted');

  const ow = norm(tags['oneway:motor_vehicle'] ?? tags['oneway:vehicle'] ?? tags.oneway);
  let forward = true;
  let backward = true;

  if (ow && YES.has(ow)) backward = false;
  else if (ow && REVERSE.has(ow)) forward = false;
  else if (ow && NO.has(ow)) { /* mao dupla explicita */ }
  else if (ow === 'reversible' || ow === 'alternating') flags.push('reversible');
  else if (ow) flags.push('unknown-oneway-value');
  else if (tags.junction === 'roundabout' || tags.junction === 'circular' || tags.highway === 'motorway') {
    backward = false;
  } else if (tags.highway?.endsWith('_link')) {
    flags.push('link-without-oneway');
  }

  if (tags.oneway === undefined && tags['oneway:conditional']) flags.push('conditional');

  for (const mode of ['motor_vehicle', 'vehicle']) {
    if (norm(tags[`${mode}:forward`]) === 'no') forward = false;
    if (norm(tags[`${mode}:backward`]) === 'no') backward = false;
  }

  return { forward, backward, flags };
}
```

Esse modulo precisa de testes unitarios com tabela de casos (`oneway=-1`, rotatoria sem tag, `oneway=no` em rotatoria, `access=no` + `motor_vehicle=yes`, `oneway:bicycle=no` etc.). E o ponto mais barato para garantir que o mapa e o simulador concordam.

### 1.3 De `way` OSM para arestas dirigidas

O grafo **nao** deve ter uma aresta por `way`. Passos:

1. Juntar todas as `ways` da area (depois do merge dos tiles, ver secao 2) e contar quantas `ways` usam cada node.
2. Um node vira **vertice** do grafo se for ponta de alguma `way` ou se for usado por 2+ `ways` (cruzamento). Opcional: nodes com `highway=traffic_signals`, `stop`, `give_way` tambem viram vertices, pois carregam controle de cruzamento.
3. Cortar cada `way` nos vertices, gerando **segmentos**. Cada segmento guarda: `wayId`, `fromNode`, `toNode` (na ordem da `way`), geometria, tags relevantes, comprimento.
4. Para cada segmento, gerar as **arestas dirigidas** conforme `carAccess`:
   - `forward` -> aresta `fromNode -> toNode` com a geometria na ordem original.
   - `backward` -> aresta `toNode -> fromNode` com a geometria **invertida**.

Com isso a regra de desenho fica trivial: **a seta sempre segue a ordem das coordenadas da aresta**. Nao existe `icon-rotate` condicional nem logica de sentido no frontend.

IDs estaveis:

- Segmento (unidade de edicao): `seg:{wayId}:{fromNode}:{toNode}`.
- Aresta (unidade de simulacao): `edge:{wayId}:{fromNode}:{toNode}:f` ou `:b`.

`edgeOverrides` deve ser indexado pelo ID do segmento, com valor `forward | backward | both | closed` relativo a ordem da `way`. Assim o override sobrevive a reimportacoes enquanto a `way` e os nodes existirem, e da para detectar override orfao quando o OSM mudar.

Tambem importar relacoes `type=restriction` (proibido virar a esquerda etc.). Sem elas o simulador permite conversoes proibidas e a comparacao entre propostas fica distorcida.

### 1.4 Renderizacao no MapLibre

Uma `FeatureCollection` com **uma feature por aresta dirigida**, propriedades `id`, `segmentId`, `twoWay` (o segmento tem os dois sentidos), `highway`, `edited`.

Para mao dupla, deslocar cada aresta para o lado direito do seu sentido (Brasil dirige pela direita). Duas opcoes:

- `line-offset` positivo na camada de linha (positivo = direita em relacao ao sentido da linha). Simples, mas camadas de simbolo nao tem `line-offset`, entao as setas ficam no centro.
- Deslocar a geometria no backend ou no worker (ex.: `@turf/line-offset`, verificar o sinal com um caso conhecido). Linha e setas ficam alinhadas e cada sentido e clicavel separadamente. **Recomendado.**

```ts
function arrowImage(size = 32): ImageData {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#000';
  ctx.beginPath(); // seta apontando para a DIREITA (+X)
  ctx.moveTo(size * 0.2, size * 0.2);
  ctx.lineTo(size * 0.85, size * 0.5);
  ctx.lineTo(size * 0.2, size * 0.8);
  ctx.closePath();
  ctx.fill();
  return ctx.getImageData(0, 0, size, size);
}

function addRoadLayers(map: maplibregl.Map, edges: GeoJSON.FeatureCollection) {
  if (!map.hasImage('arrow')) map.addImage('arrow', arrowImage(), { sdf: true });

  map.addSource('edges', { type: 'geojson', data: edges, promoteId: 'id' });

  map.addLayer({
    id: 'edges-line',
    type: 'line',
    source: 'edges',
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': [
        'case',
        ['boolean', ['feature-state', 'selected'], false], '#f97316',
        ['get', 'edited'], '#16a34a',
        ['get', 'twoWay'], '#64748b',
        '#2563eb',
      ],
      'line-width': ['interpolate', ['linear'], ['zoom'], 12, 1, 18, 6],
    },
  });

  map.addLayer({
    id: 'edges-arrows',
    type: 'symbol',
    source: 'edges',
    minzoom: 15,
    layout: {
      'symbol-placement': 'line',
      'symbol-spacing': 60,
      'icon-image': 'arrow',
      'icon-size': ['interpolate', ['linear'], ['zoom'], 15, 0.35, 19, 0.7],
      'icon-rotation-alignment': 'map',
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
      'icon-keep-upright': false,
    },
    paint: { 'icon-color': '#0f172a' },
  });
}

// setStyle() apaga imagens e camadas customizadas
map.on('style.load', () => addRoadLayers(map, currentEdges));
```

Outros pontos:

- Hover/selecao com `feature-state` (por isso o `promoteId`), nunca recriando a source a cada clique.
- Ao editar, atualizar so a feature alterada no estado e chamar `source.setData` com debounce, ou usar `updateData` (diff) nas versoes do MapLibre que suportam.
- Camada de "hit area" invisivel e mais larga (`line-width` 14, `line-opacity` 0) para facilitar o clique em telas touch.
- Legenda fixa: azul = mao unica, cinza = mao dupla, verde = editado, amarelo = dado suspeito (flags da secao 1.2).

### 1.5 Edicao pelo usuario

- Clique no segmento abre painel com os estados: `forward`, `backward`, `both`, `closed`, `restaurar original`. Mostrar setas de preview antes de confirmar.
- Pilha de undo/redo (`Ctrl+Z` / `Ctrl+Shift+Z`) sobre a lista de overrides.
- Validacao local imediata (rodar no Web Worker): componentes fortemente conexos (Tarjan/Kosaraju). Destacar em vermelho os vertices que deixaram de alcancar ou de ser alcancados pelo resto da rede ("rua sem saida criada", "bairro ilhado").
- Avisos de sanidade: mao unica que termina em outra mao unica contra o sentido (beco sem saida), rotatoria invertida, rodovia virada.
- Modo comparacao: original x proposta lado a lado ou com slider (swipe).

### 1.6 "Fluxo de transito que o usuario quiser"

Alem dos sentidos, o usuario precisa controlar a **demanda** (de onde para onde os carros vao), senao a simulacao usa origem/destino aleatorio e o resultado nao representa nenhum cenario real.

Proposta:

- Ferramenta de **zonas**: usuario desenha poligonos (ou escolhe bairros) e marca como origem/destino.
- Ferramenta de **fluxo**: arrastar de uma zona para outra cria um par OD com volume (veiculos/hora) e periodo.
- Presets: "pico manha: bairros -> centro", "pico tarde: centro -> bairros", "saida de escola", "evento no estadio".
- A demanda vira um objeto proprio (`DemandScenario`), versionado e reutilizavel. **A proposta e o mapa original precisam rodar com a mesma demanda e a mesma seed**, senao a comparacao nao vale.
- Default automatico (P1): gerar demanda por modelo gravitacional a partir de uso do solo do OSM (`landuse`, `building`, `amenity`, `shop`) ou de dados do IBGE por setor censitario.

---

## 2. Areas grandes (raio de 10 km)

### 2.1 Por que falha hoje

Um raio de 10 km e uma bbox de ~20 x 20 km (~400 km²). Com todas as vias, em area urbana densa isso pode dar dezenas de milhares de `ways`, centenas de milhares de nodes e dezenas de MB de JSON. Os limites que aparecem:

| Limite | Efeito |
|--------|--------|
| Overpass publica: `timeout` padrao de 180 s (e 25 s em queries copiadas do Overpass Turbo), `maxsize` padrao, poucos slots simultaneos por IP | `504`, `429`, "runtime error: Query timed out" ou "out of memory" |
| Politica de uso da instancia principal: ordem de 10.000 queries e 1 GB por dia | Bloqueio temporario se abusar |
| Query com `around:10000` | Muito mais lenta que bbox |
| Query `out body; >; out skel qt;` | Resposta duplicada (ways + nodes separados), muito maior que `out geom` |
| Vercel Functions: corpo de request/response ~4,5 MB e tempo maximo de execucao | Route handler do Next nao consegue nem devolver o resultado |
| MongoDB: documento maximo de 16 MB | `RoadNetwork` com `nodes` e `edges` num documento so estoura com areas medias |
| Navegador: parse de JSON grande e GeoJSON com centenas de milhares de features na thread principal | Aba trava |

Ou seja: nao e so a Overpass. Mesmo que a Overpass respondesse, Vercel, Mongo e navegador quebrariam na sequencia.

### 2.2 Estrategia: tiles + fila + cache compartilhado

Sim, da para fazer varias chamadas. Abordagem recomendada:

```text
Frontend (centro + raio ou poligono)
  -> POST /imports  { polygon }            # API so cria o job, responde rapido
       -> Worker de importacao (fora da Vercel)
            1. calcula tiles z13 que cobrem o poligono
            2. para cada tile: cache hit? usa : busca na Overpass (fila, concorrencia 2, retry)
            3. merge + dedupe por id de way e node
            4. recorta pelo poligono (ways que cruzam a borda entram inteiras)
            5. monta grafo (secao 1.3) UMA vez, sobre o merge
            6. salva grafo em object storage + metadados no banco
  <- GET /imports/:id  { status, progresso: 18/25 tiles }
  <- grafo servido por tiles vetoriais ou por chunks
```

Pontos chave:

- **Tile fixo (slippy map z13)**, nao a bbox do usuario. z13 tem ~4,5 km de lado na latitude de Itatiba; raio de 10 km = ~25 a 36 tiles, dependendo do alinhamento com a grade. Para areas muito densas, subdividir o tile em 4 (z14) se a resposta vier com erro de tamanho/tempo (subdivisao adaptativa).
- **Cache por tile**, compartilhado entre usuarios e regioes. Duas regioes que se sobrepoem reaproveitam tiles. TTL de 7 a 30 dias (OSM muda pouco para esse uso). Chave: `osm:{z}/{x}/{y}:{versaoDoFiltro}`.
- **Grafo montado depois do merge**, nunca por tile. Montar por tile quebra as arestas que cruzam a borda e duplica vertices.
- **Fila com concorrencia baixa (1 a 2)** e backoff exponencial com jitter em `429`/`504`. Consultar `/api/status` da Overpass para saber se ha slot livre antes de disparar.
- **User-Agent** identificando o projeto e um contato (exigencia de boa conduta na Overpass publica).
- **Progresso visivel**: o usuario ve "carregando 18 de 25 blocos" e o mapa vai preenchendo, em vez de um spinner que morre em timeout.

Referencia de implementacao:

```ts
type BBox = { south: number; west: number; north: number; east: number };
type Tile = { z: number; x: number; y: number };

const R = 6_371_000;

export function bboxFromRadius(lat: number, lon: number, radiusM: number): BBox {
  const dLat = (radiusM / R) * (180 / Math.PI);
  const dLon = dLat / Math.cos((lat * Math.PI) / 180);
  return { south: lat - dLat, north: lat + dLat, west: lon - dLon, east: lon + dLon };
}

const lon2x = (lon: number, n: number) => Math.floor(((lon + 180) / 360) * n);
const lat2y = (lat: number, n: number) => {
  const r = (lat * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n);
};

export function tilesForBBox(b: BBox, z = 13): Tile[] {
  const n = 2 ** z;
  const tiles: Tile[] = [];
  for (let x = lon2x(b.west, n); x <= lon2x(b.east, n); x++)
    for (let y = lat2y(b.north, n); y <= lat2y(b.south, n); y++) tiles.push({ z, x, y });
  return tiles;
}

export function tileToBBox({ z, x, y }: Tile): BBox {
  const n = 2 ** z;
  const lon = (x: number) => (x / n) * 360 - 180;
  const lat = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI;
  return { west: lon(x), east: lon(x + 1), north: lat(y), south: lat(y + 1) };
}

async function fetchTile(tile: Tile, attempt = 0): Promise<OverpassJson> {
  const key = `osm:${tile.z}/${tile.x}/${tile.y}:${FILTER_VERSION}`;
  const cached = await cache.get(key);
  if (cached) return cached;

  const res = await fetch(OVERPASS_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'User-Agent': 'TrafficBetter/0.1 (+https://github.com/vitor-92/traffic-better)',
    },
    body: 'data=' + encodeURIComponent(buildQuery(tileToBBox(tile))),
  });

  if (res.status === 429 || res.status === 504) {
    if (attempt >= 5) throw new Error(`overpass: tile ${key} falhou apos ${attempt} tentativas`);
    await sleep(2 ** attempt * 1000 + Math.random() * 1000);
    return fetchTile(tile, attempt + 1);
  }
  if (!res.ok) throw new Error(`overpass: ${res.status} em ${key}`);

  const json = (await res.json()) as OverpassJson;
  if (json.remark?.includes('runtime error')) {
    // tile denso demais: subdividir em 4 tiles z+1 e juntar
    return mergeOverpass(await Promise.all(children(tile).map((t) => fetchTile(t))));
  }
  await cache.set(key, json, { ttlDays: 14 });
  return json;
}

export async function importArea(tiles: Tile[], onProgress: (done: number, total: number) => void) {
  const results: OverpassJson[] = [];
  let done = 0;
  await runPool(tiles, 2, async (t) => {
    results.push(await fetchTile(t));
    onProgress(++done, tiles.length);
  });
  return mergeOverpass(results); // dedupe por way.id e node.id
}
```

### 2.3 Query otimizada

```text
[out:json][timeout:120];
(
  way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link)$"]
     ["area"!="yes"]
     ({{south}},{{west}},{{north}},{{east}});
);
out body geom qt;
node(w)[highway~"^(traffic_signals|stop|give_way|crossing)$"];
out body qt;
rel["type"="restriction"]({{south}},{{west}},{{north}},{{east}});
out body qt;
```

- `out body geom` devolve tags, lista de ids dos nodes **e** coordenadas na mesma resposta. Elimina o `>; out skel` (resposta bem menor e sem segunda passada).
- Filtro de `highway` so com vias para carro. Remove `service`, `track`, `footway`, `path`, `cycleway`, `pedestrian`, `steps`, `construction`, que costumam ser metade ou mais do volume.
- `service` pode voltar como opcao "detalhado" para areas pequenas (estacionamentos, acessos).
- Para areas grandes, nivel de detalhe por anel: dentro de 3 km todas as vias acima; de 3 a 10 km so de `tertiary` para cima. Reduz muito o grafo sem perder as rotas principais.

### 2.4 Entrega para o frontend

- Nunca mandar o grafo inteiro como um GeoJSON unico. Opcoes, da mais simples para a mais robusta:
  1. GeoJSON por tile z13 servido de cache/CDN; frontend carrega os tiles visiveis. Bom para o MVP.
  2. Vector tiles (MVT) gerados do grafo (ex.: `tippecanoe` ou geracao no Rust) e servidos como PMTiles em object storage + CDN. Melhor para 10 km+.
- Mostrar por zoom: `minzoom` 12 para arteriais, 14 para coletoras, 15 para locais e setas.
- Parse e transformacoes (merge, recorte, conectividade) em Web Worker.
- Coordenadas com 6 casas decimais (~10 cm), suficiente e bem menor.

### 2.5 Armazenamento

- Grafo **nao** pode ficar num documento Mongo so (16 MB). Duas opcoes:
  - Grafo serializado (JSON comprimido, MessagePack ou FlatBuffers) em object storage (S3/R2), com `RoadNetwork` guardando so metadados, hash e URL. **Recomendado**: o simulador baixa direto, sem passar pela API web.
  - Uma colecao/tabela de arestas com indice geoespacial (se for usar PostGIS, ver 3.3).

### 2.6 Caminho de longo prazo: dados OSM proprios

A Overpass publica e otima para prototipar, mas nao para produto. Quando o uso crescer (P1/P2):

- Baixar o extrato `.osm.pbf` do estado/regiao (Geofabrik, atualizacao diaria), recortar com `osmium extract` e gerar o grafo inteiro offline num job agendado (Rust com crate `osmpbf`, ou `osmium` + script). Import vira leitura local: milissegundos, sem limite de raio.
- Alternativa intermediaria: instancia propria da Overpass via Docker carregada so com o extrato regional.
- Versionar cada snapshot (`osmSnapshot: 2026-10-01`) e guardar em `RoadNetwork.sourceVersion` para reprodutibilidade das simulacoes e do ranking.

### 2.7 Limites sugeridos para o MVP

| Item | Limite |
|------|--------|
| Raio maximo | 10 km (ou area de poligono equivalente, ~315 km²) |
| Detalhe completo | ate 3 km do centro |
| Tiles por import | 40 (z13) |
| Imports simultaneos por usuario | 1 |
| Imports por usuario por dia | 10 (cache hit nao conta) |
| Veiculos por simulacao | escalar por tamanho do grafo (ver 3.4) |

---

## 3. Revisao geral: todas as melhorias

### 3.1 Processo e planejamento

- **P0 - Fatia vertical antes de fundacao completa.** A fase 01 coloca auth, Prisma, layout e navegacao antes de qualquer validacao do nucleo. Inverter: primeiro um spike "Itatiba centro -> grafo -> setas no mapa -> clicar e inverter -> rodar simulacao minima -> numero na tela". Auth, ranking e layout vem depois que esse loop funcionar.
- **P0 - Commitar codigo cedo e sempre.** Os problemas relatados aconteceram em codigo que nao esta no repositorio. Sem codigo versionado nao ha revisao, historico nem CI.
- **P1 - ADRs** (`docs/adr/0001-...md`) para decisoes grandes: banco, motor de simulacao, formato do grafo, fonte OSM. O `planejamento.md` mistura visao, stack e decisao; com ADR fica claro o que foi decidido, quando e por que.
- **P1 - Criterios de aceite testaveis.** Varios criterios em `tasks/` sao subjetivos ("Sistema carrega vias reais"). Trocar por casos verificaveis: "Rotatoria da Praca X aparece com setas no sentido anti-horario", "Import de raio 10 km em Itatiba termina em menos de 3 min sem cache".
- **P1 - Area de referencia fixa** (ex.: centro de Itatiba) com dados congelados em `fixtures/` para teste, demo e benchmark.
- **P1 - README raiz** explicando o projeto, como rodar e onde esta cada coisa (hoje nao existe).
- **P2 - Glossario** (segmento, aresta, proposta, cenario, demanda, rodada) para humanos e agentes usarem os mesmos termos.

### 3.2 Arquitetura

- **P0 - Um so lugar para OSM -> grafo.** Hoje o plano espalha a conversao entre frontend (Turf), API Next e Rust. Regras de sentido divergentes entre mapa e simulador sao exatamente o tipo de bug relatado. Recomendacao: o import e a montagem do grafo ficam num **worker** (Rust, junto do simulador, ou Node fora da Vercel). O frontend so renderiza o que o worker produziu.
- **P0 - Tirar processamento pesado da Vercel.** Route handlers servem para CRUD e para criar jobs. Import OSM e simulacao rodam em worker com fila.
- **P0 - Contrato tipado entre web e simulador.** Definir o schema uma vez e gerar o resto: structs Rust com `serde` + `schemars` gerando JSON Schema, e tipos TS gerados a partir dele (ou `ts-rs`/`typeshare`). Evita divergencia silenciosa de campos.
- **P1 - Monorepo** com `pnpm` + `turbo` para `apps/web` e `packages/*`, e `cargo workspace` para `services/simulator` e `crates/osm-graph`. Uma pasta `contracts/` com os schemas.
- **P1 - Separar nucleo da simulacao de IO.** Crate `sim-core` sem HTTP/banco (testavel, roda em benchmark, pode virar WASM para preview no navegador), crate `sim-service` com axum, fila e storage.
- **P1 - Fila simples primeiro.** Em vez de Redis/BullMQ no MVP: tabela/colecao de jobs com status e lock (`SELECT ... FOR UPDATE SKIP LOCKED` no Postgres, ou `findOneAndUpdate` atomico no Mongo). Redis so quando houver necessidade real.
- **P1 - Artefatos grandes em object storage** (grafos, resultados por aresta, replays). Banco guarda metadados e ponteiros.
- **P2 - Simulacao no navegador para preview.** `sim-core` compilado para WASM rodando uma versao reduzida (poucos veiculos, 5 min virtuais) da feedback instantaneo enquanto o usuario edita; a rodada oficial roda no servidor.

### 3.3 Dados e banco

- **P0 - Reavaliar MongoDB + Prisma.** Problemas concretos para este dominio:
  - Limite de 16 MB por documento (grafo, resultados por aresta).
  - Prisma com Mongo nao tem `prisma migrate` e tem suporte limitado a consultas geoespaciais (precisa de raw queries).
  - O dado central do projeto e geoespacial e de grafo.
  - **Recomendacao: PostgreSQL + PostGIS** (Neon, Supabase ou Railway). Indices espaciais, recorte por poligono, `ST_Intersects`, migrations, JSONB para dados semi-estruturados e, se necessario, `pgRouting`. Prisma continua funcionando (geometria via raw/extensao) ou Drizzle, que lida melhor com tipos customizados.
  - Se o Mongo for mantido: grafo fora do documento (object storage), indices `2dsphere`, e acesso geoespacial via driver nativo.
- **P1 - Modelo de dados ajustado:**
  - `RoadNetwork`: `osmSnapshot`, `filterVersion`, `graphUrl`, `graphHash`, `stats` (vertices, arestas, km).
  - `MapProposal`: `edgeOverrides` por `segmentId` (secao 1.3), `parentProposalId` (fork de proposta de outra pessoa), `version`.
  - Nova entidade `DemandScenario` (secao 1.6).
  - Nova entidade `ScenarioSet` (conjunto oficial de cenarios usado no ranking, ver 3.5).
  - `Simulation`: `engineVersion`, `networkHash`, `demandScenarioId`, `seeds[]`.
  - `RankingEntry`: indexado por `(regionId, scenarioSetId, engineVersion)`.
- **P1 - Velocidade padrao brasileira** quando faltar `maxspeed`: CTB art. 61 (urbano: transito rapido 80, arterial 60, coletora 40, local 30 km/h), mapeado a partir de `highway`. Interpretar tambem `maxspeed=BR:urban` e unidades (`mph`).
- **P1 - Faixas padrao** quando faltar `lanes` (ex.: 1 por sentido em `residential`, 2 em `primary`) com flag de "estimado".
- **P2 - Dados reais:** GTFS de onibus, contagens volumetricas da prefeitura, Pesquisa OD (quando existir para a regiao), velocidade media de fontes abertas.

### 3.4 Simulacao

- **P0 - Avaliar Eclipse SUMO antes de escrever o motor do zero.** SUMO e open source, validado academicamente, ja importa OSM (`netconvert` trata sentidos, cruzamentos, semaforos e restricoes de conversao), tem modo microscopico e mesoscopico (`--mesosim`), e roda headless. Caminho pragmatico:
  - MVP: worker que gera rede SUMO a partir do grafo + overrides, roda SUMO e extrai metricas. Valida o produto em semanas.
  - Em paralelo ou depois: motor Rust proprio, usando o SUMO como **referencia de validacao** (mesmo cenario, metricas parecidas).
- **P0 - Controle de cruzamento no MVP.** Sem semaforo/preferencia, mudar sentidos nao altera conflitos nos cruzamentos e o score nao mede o que importa. Minimo: prioridade por hierarquia de via, `stop`/`give_way` do OSM e semaforo de tempo fixo onde houver `highway=traffic_signals`.
- **P0 - Comparacao justa.** Proposta e original rodam com a mesma rede base, mesma demanda e mesmas seeds. O score e o **delta relativo ao original**, nao valor absoluto.
- **P1 - Modelo de comportamento conhecido.** Trocar os parametros ad-hoc dos perfis por modelos estabelecidos:
  - Car-following: **IDM** (Intelligent Driver Model) com parametros `v0` (velocidade desejada), `T` (headway), `s0` (distancia minima), `a` (aceleracao), `b` (desaceleracao confortavel). Os perfis cauteloso/normal/agressivo viram conjuntos de parametros IDM, mais faceis de justificar.
  - Troca de faixa: **MOBIL** (fator de "polidez" substitui `laneChangeAggressiveness`).
  - Escolha de rota: `routeRiskTolerance` vira peso entre tempo esperado e variancia.
- **P1 - Granularidade por tamanho de area.** Microscopico (veiculo a veiculo) para areas de ate ~2-3 km; mesoscopico (filas por aresta, modelo tipo MATSim/queue) para raio de 10 km. Os dois com o mesmo grafo e o mesmo score.
- **P1 - Atribuicao de trafego iterativa.** Com rota fixa por Dijkstra no inicio, ninguem desvia de congestionamento e a proposta e penalizada injustamente (ou o contrario). Fazer N iteracoes: simula, atualiza tempos por aresta, uma fracao dos motoristas re-roteia (aproxima equilibrio de usuario). Ou re-roteamento dinamico durante a simulacao.
- **P1 - Roteamento rapido.** Dijkstra por veiculo nao escala para 10 km com dezenas de milhares de veiculos. Opcoes: A* com heuristica de distancia, cache por par de zonas, Contraction Hierarchies (crate `fast_paths`).
- **P1 - Paralelismo sem race condition com rayon.** Atualizar agentes em paralelo escrevendo ocupacao de aresta compartilhada gera corrida ou nao-determinismo. Padrao recomendado: fase 1 em paralelo calcula a *intencao* de cada agente (leitura do estado anterior, imutavel); fase 2 aplica por aresta (paralelo por aresta, cada uma resolve sua fila em ordem deterministica). RNG por agente derivado de `(seed, agentId, step)` para resultado identico independente da quantidade de threads.
- **P1 - Varias seeds por rodada oficial** (ex.: 5) e resultado com media e intervalo de confianca. Um ganho de 1% com variancia de 3% nao e melhoria.
- **P1 - Warm-up.** Descartar os primeiros minutos simulados (rede vazia) das metricas.
- **P1 - Perfis em YAML puro** (`profiles/*.yaml`) com Markdown so como documentacao, ou manter Markdown com front matter mas validar com schema na carga (rejeitar perfil invalido com erro claro).
- **P2 - Replay visual** com deck.gl `TripsLayer` sobre o MapLibre, a partir de trajetorias amostradas (nao todos os veiculos, nao todos os passos).
- **P2 - Heatmap de congestionamento por aresta** (original x proposta, e diferenca).
- **P2 - Eventos:** bloqueio de via (obra), acidente, evento, chuva (reduz `v0` e aumenta `T`).
- **P2 - Pedestres, onibus (GTFS), ciclovias** como impacto da proposta, nao so carros.
- **P2 - Otimizacao automatica:** busca local / algoritmo genetico sobre os overrides usando o modo mesoscopico como funcao de avaliacao; sugerir "top 3 mudancas" ao usuario.

### 3.5 Score e ranking

- **P0 - Score relativo e normalizado:** `score = melhoria % ponderada` em relacao ao original no mesmo cenario. Permite comparar regioes diferentes.
- **P0 - Ranking com cenarios oficiais.** Se cada usuario escolhe volume e perfil, as entradas do ranking nao sao comparaveis. Definir por regiao um `ScenarioSet` oficial (ex.: pico manha, pico tarde, fora de pico, com demanda fixa). Ranking = media nos cenarios oficiais. Simulacoes livres continuam existindo, mas fora do ranking.
- **P0 - Score recalculado no servidor** com versao do motor gravada. Nunca aceitar metrica vinda do cliente. Mudou o motor, abrir novo ranking ou re-rodar as propostas.
- **P1 - Penalidades de realismo,** senao o ranking e dominado por propostas absurdas (ex.: tudo mao unica para um lado):
  - Acessibilidade: toda origem/destino continua alcancavel (forte componente conexo).
  - Desvio medio para moradores: quanto a mais cada viagem percorre.
  - Numero de alteracoes (custo de implantacao de placas/sinalizacao).
  - Viagens por vias locais/residenciais (trafego de passagem em bairro).
  - Acesso de emergencia (hospital, bombeiros) a partir de pontos fixos.
- **P1 - Metricas exibidas alem do score:** tempo medio, percentis (p50, p90), atraso total (veiculo-hora), viagens concluidas, km rodados (proxy de emissao), filas maximas.
- **P1 - Anti-abuso:** limite de submissoes por usuario e regiao, deteccao de propostas duplicadas (hash dos overrides), revisao de propostas no topo.
- **P2 - Votacao comunitaria** separada do score tecnico ("melhor tecnicamente" x "mais apoiada").

### 3.6 Frontend e UX

- **P0 - Selecao por centro + raio** (clique + slider ate 10 km) alem de retangulo/poligono, com estimativa em tempo real ("~30 tiles, ~1 min") antes de confirmar.
- **P0 - Import assincrono com progresso** e mapa preenchendo por tile.
- **P1 - Busca de endereco/bairro** (Nominatim ou Photon, respeitando politica de uso, ou geocoder proprio).
- **P1 - Undo/redo, atalhos de teclado,** lista lateral das alteracoes feitas com "ir para" e "desfazer esta".
- **P1 - Comparacao original x proposta** com swipe e com mapa de diferenca.
- **P1 - Camada de qualidade de dados** (vias com flags suspeitas) e link "corrigir no OpenStreetMap" (abre o iD na via). Contribui de volta ao OSM.
- **P1 - Basemap sem dependencia de terceiros:** Protomaps/PMTiles hospedado em object storage, ou provedor com cota gratuita. Evitar depender de tiles publicos do OSM (politica de uso proibe uso pesado).
- **P1 - Mobile:** hit area maior, painel inferior em vez de lateral, gestos sem conflito com o mapa.
- **P1 - Acessibilidade:** setas e cores com contraste, legenda textual, nao depender so de cor (usar padrao tracejado para "editado").
- **P2 - Onboarding guiado** ("inverta esta rua e veja o que acontece") com cenario de exemplo.
- **P2 - Pagina publica da proposta** com GIF/video before-after gerado automaticamente para compartilhar.

### 3.7 Infra e deploy

- **P0 - Worker fora de serverless** para import e simulacao: Fly.io Machines (sobe maquina por job e desliga), Railway ou VPS. Escala a zero, paga por uso.
- **P1 - Object storage** (Cloudflare R2 nao cobra egress) para grafos, tiles PMTiles, resultados e replays.
- **P1 - Docker Compose local** com web, worker, banco (Postgres/PostGIS ou Mongo) e MinIO (S3 local), para rodar tudo offline com a area de fixture.
- **P1 - CI no GitHub Actions:** lint, typecheck, testes TS, `cargo fmt --check`, `cargo clippy -D warnings`, `cargo test`, build das imagens. Cache do `pnpm` e do `cargo`.
- **P1 - Preview deploys** por PR (Vercel ja faz para o web).
- **P1 - Ambientes separados** (dev/staging/prod) com bancos separados.
- **P2 - IaC leve** (`fly.toml`, Terraform so se crescer).
- **P2 - Job agendado** para atualizar o snapshot OSM regional (secao 2.6).

### 3.8 Qualidade e testes

- **P0 - Testes de tabela** para `carAccess` (secao 1.2) e para a montagem do grafo (way com cruzamento no meio vira 2 segmentos; `oneway=-1` inverte geometria; rotatoria vira ciclo dirigido).
- **P0 - Golden test do import:** fixture OSM congelada da area de referencia -> grafo esperado (contagem de vertices/arestas, sentidos de vias conhecidas).
- **P1 - Testes de determinismo do simulador:** mesma seed e mesmo input -> mesmo hash de resultado, com 1 e com N threads.
- **P1 - Testes de propriedade** (`proptest`) no simulador: conservacao de veiculos (criados = concluidos + em rede + abortados), nenhuma ocupacao acima da capacidade, tempo nunca negativo.
- **P1 - Teste de contrato** web <-> simulador validando contra o JSON Schema.
- **P1 - E2E com Playwright** do fluxo principal: selecionar area de fixture, inverter via, rodar simulacao com mock rapido, ver resultado.
- **P1 - Benchmarks** (`criterion`) com grafos de 1 km, 3 km e 10 km rodando no CI noturno para detectar regressao.
- **P2 - Validacao contra SUMO** em cenarios simples (secao 3.4).

### 3.9 Observabilidade e custo

- **P1 - OpenTelemetry** (traces) do request web ate o job no worker, com `trace_id` gravado no job. `tracing` + `tracing-opentelemetry` no Rust.
- **P1 - Metricas por job:** tiles buscados x cache hit, tempo de Overpass, tamanho do grafo, tempo de simulacao, memoria maxima, veiculos/segundo.
- **P1 - Sentry** no web e no worker (Rust tem SDK).
- **P1 - Custo por simulacao** estimado e registrado; limites por usuario derivados disso.
- **P2 - Painel admin** com fila, falhas, uso da Overpass e custo diario.

### 3.10 Seguranca, licenca e compliance

- **P0 - Licenca ODbL do OpenStreetMap.** Exibir atribuicao "© OpenStreetMap contributors" no mapa. O grafo derivado e as propostas sao *derived database*: se forem disponibilizados publicamente, precisam ficar sob ODbL. Definir isso cedo, inclusive nos termos de uso.
- **P0 - Respeitar politicas de uso** da Overpass, Nominatim e tiles do OSM (User-Agent, limites, cache). Uso abusivo leva a bloqueio por IP do servidor inteiro.
- **P1 - Licenca do proprio projeto** (ex.: AGPL ou MIT para o codigo; ODbL para dados), coerente com a proposta colaborativa.
- **P1 - Rate limit** por usuario e por IP nas rotas que criam jobs (import, simulacao).
- **P1 - Validacao de entrada** com schema (Zod no web, `serde` + validacao no Rust): tamanho de poligono, numero de vertices, soma de percentuais dos perfis, limites de veiculos e duracao.
- **P1 - LGPD:** coletar o minimo (nome, email), politica de privacidade, exclusao de conta e anonimizacao de propostas no ranking quando pedido.
- **P1 - Secrets** fora do repositorio (`.env.example` versionado, valores no provedor). Nao existe `.gitignore` no repositorio ainda: criar antes do primeiro codigo.
- **P2 - Moderacao** de nomes/descricoes de propostas e comentarios.

### 3.11 Produto e ideias novas

- **P1 - Foco geografico inicial em Itatiba.** Dados curados, cenarios oficiais bem feitos, demanda calibrada. Uma cidade bem feita vende mais que o Brasil inteiro mal feito.
- **P1 - Parceria com a prefeitura / Demutran** para obter contagens, semaforos e plano viario. Em troca, relatorio das melhores propostas.
- **P1 - Desafios tematicos** ("desafogue a saida da escola X das 7h as 8h"), com cenario fixo e ranking proprio. Engaja e gera propostas comparaveis.
- **P1 - Fork de proposta:** partir da proposta de outra pessoa e melhorar, com credito ao autor original.
- **P2 - Simulador de obras e eventos:** "se fecharmos esta rua por 3 meses, o que acontece?". Util para a prefeitura e para comercio.
- **P2 - Relatorio PDF** automatico (antes/depois, mapas, metricas, metodologia) para levar a audiencias publicas e camara.
- **P2 - Modo educacional** para escolas e faculdades de engenharia (cenarios didaticos, explicacao de IDM, conectividade).
- **P2 - Sugestao automatica** ("o algoritmo encontrou estas 3 mudancas que reduzem 12% do atraso") como ponto de partida para o usuario.
- **P2 - Assistente em linguagem natural** ("o que acontece se a Rua X virar mao unica sentido centro?") que traduz a pergunta em overrides e roda a simulacao.
- **P2 - Impacto alem de carros:** pedestres, onibus, ciclistas, ruido e emissao estimada, seguranca viaria (pontos de conflito).

### 3.12 Configuracao de agentes (OpenCode)

- **P1 - Contexto fixo do orquestrador esta rigido demais.** `traffic-orchestrator.md` manda "Use MongoDB Atlas com Prisma" e "Use Rust para a simulacao". Se as decisoes da secao 3 mudarem (PostGIS, SUMO no MVP), os agentes vao continuar empurrando a stack antiga. Trocar por "siga as decisoes registradas em `docs/adr/`".
- **P1 - Agentes devem consultar este documento** e os ADRs: adicionar `docs/melhorias.md` (ou os ADRs derivados dele) em `instructions` no `opencode.json`.
- **P1 - Agente QA com checklist concreto** (secao 3.8) em vez de diretrizes gerais.
- **P2 - Reduzir especialistas sobrepostos** (`backend-engineer` x `data-ranking-engineer` x `product-planner` tocam score/ranking). Menos agentes com fronteiras claras geram menos contradicao.

---

## 4. Plano de acao sugerido

Ordem recomendada, cada item entregavel e verificavel:

1. **Decisoes (1-2 dias):** ADRs para banco (PostGIS x Mongo), motor no MVP (SUMO x Rust proprio), onde roda import/simulacao (worker fora da Vercel), formato e armazenamento do grafo.
2. **Esqueleto minimo:** monorepo, `.gitignore`, README, CI basico, Docker Compose.
3. **Import OSM correto:** `carAccess` + montagem do grafo + testes de tabela + golden test com fixture de Itatiba.
4. **Import de area grande:** tiles z13, cache, fila com backoff, progresso. Meta: raio de 10 km em menos de 3 min sem cache e menos de 5 s com cache.
5. **Mapa:** render por aresta dirigida com offset, setas corretas, legenda, selecao por centro + raio.
6. **Editor:** overrides por segmento, undo/redo, validacao de conectividade em Web Worker.
7. **Demanda:** zonas + fluxos OD + presets; demanda compartilhada entre original e proposta.
8. **Simulacao MVP:** SUMO ou motor proprio com controle de cruzamento, varias seeds, score relativo.
9. **Ranking com cenarios oficiais** e score recalculado no servidor.
10. **Auth, pagina publica, compartilhamento,** observabilidade e limites.
11. **Backlog P2** conforme uso real.

Atualizar `docs/planejamento.md` e `tasks/` conforme as decisoes do passo 1 forem tomadas.
