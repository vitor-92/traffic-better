# Area grande: tiles, Overpass, cache

## Por que area grande falha

- Overpass publica: timeout, `429` (sem slot), `504` (carga), "out of memory" com bbox grande. Politica de uso da instancia principal na ordem de 10.000 queries e 1 GB por dia.
- `around:10000` e muito mais lento que bbox.
- `out body; >; out skel qt;` devolve ways e nodes separados: resposta bem maior que `out body geom`.
- Vercel Function: resposta ~4,5 MB e tempo limitado. Import nao roda la.
- Mongo: documento maximo de 16 MB. Grafo nao vai num documento.
- Navegador: parse de JSON gigante trava a aba.

## Tiles

z13 tem ~4,5 km de lado na latitude de Itatiba. Raio de 10 km = ~25 a 36 tiles.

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

export const children = ({ z, x, y }: Tile): Tile[] => [
  { z: z + 1, x: 2 * x, y: 2 * y }, { z: z + 1, x: 2 * x + 1, y: 2 * y },
  { z: z + 1, x: 2 * x, y: 2 * y + 1 }, { z: z + 1, x: 2 * x + 1, y: 2 * y + 1 },
];
```

Descartar tiles que nao intersectam o poligono do usuario antes de buscar.

## Query

```text
[out:json][timeout:120];
way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link)$"]["area"!="yes"]({{s}},{{w}},{{n}},{{e}});
out body geom qt;
node(w)[highway~"^(traffic_signals|stop|give_way)$"];
out body qt;
rel["type"="restriction"]({{s}},{{w}},{{n}},{{e}});
out body qt;
```

`out body geom` traz tags, ids dos nodes e coordenadas juntos. Anel externo (3-10 km): regex so ate `tertiary`.

## Busca com retry, subdivisao e cache

```ts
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
    if (attempt >= 5) throw new Error(`overpass: ${key} falhou apos ${attempt} tentativas`);
    await sleep(2 ** attempt * 1000 + Math.random() * 1000);
    return fetchTile(tile, attempt + 1);
  }
  if (!res.ok) throw new Error(`overpass: ${res.status} em ${key}`);

  const json = (await res.json()) as OverpassJson;
  if (json.remark?.includes('runtime error')) {
    if (tile.z >= 15) throw new Error(`overpass: ${key} denso demais mesmo em z15`);
    return mergeOverpass(await Promise.all(children(tile).map((t) => fetchTile(t))));
  }
  await cache.set(key, json, { ttlDays: 14 });
  return json;
}
```

- Fila com concorrencia 1-2 (`runPool`). Opcional: consultar `/api/status` antes de disparar.
- Progresso: reportar `done/total` ao job (o frontend mostra "18 de 25 blocos").
- Cache por tile e compartilhado entre usuarios. Chave inclui `FILTER_VERSION`: mudou o filtro, muda a chave.
- `mergeOverpass`: dedupe por `type+id`. Mesma way em dois tiles vem identica (geometria completa).

## Fonte propria (substitui Overpass)

`osmium extract -p area.geojson sudeste-latest.osm.pbf -o regiao.osm.pbf`, depois `osmium tags-filter` com o mesmo filtro de highway, depois o mesmo parse/montagem. Job agendado atualiza o snapshot; `osmSnapshot` = data do extrato.
