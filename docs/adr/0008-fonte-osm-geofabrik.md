# 0008 - Fonte OSM propria: extrato Geofabrik como fallback da Overpass

- Status: aceito
- Data: 2026-10-10
- Relacionada: ADR 0003 (worker), `docs/melhorias.md` 2.6

## Contexto

Durante os testes do v0 (2026-10-09/10) a Overpass publica caiu por mais de 1 hora:

- `overpass-api.de` sem resposta (nem a pagina de status), `overpass.private.coffee` e `overpass.kumi.systems` com HTTP 500 ate para a consulta trivial `node(1)`, `overpass.osm.jp` e `overpass.openstreetmap.ru` inacessiveis. Nominatim e openstreetmap.org respondiam normalmente.
- O teste de 10 km parou com 27 de 31 blocos baixados.

Medicoes da alternativa:

- Indice da Geofabrik (`index-v1.json`, 3,8 MB): 554 regioes, cobre o mundo. Para Itatiba, a menor regiao e `sudeste` (821 MB).
- Download de 821 MB a ~7,7 MB/s: ~2 min (uma vez a cada 30 dias por regiao).
- Extracao com pyosmium 4.3.1 (wheel para Windows/Linux/macOS): 10 km de raio em Itatiba em 89 s, 2.483 vias.
- Equivalencia: no raio de 1 km, PBF e Overpass trouxeram exatamente as mesmas 399 vias.

## Opcoes consideradas

1. So Overpass com retry: simples, mas o produto fica fora do ar junto com um servico gratuito de terceiros.
2. Instancia propria da Overpass: exige Docker e carga do banco por regiao; pesado para o v0.
3. Extrato Geofabrik + pyosmium no worker, mesmo formato de saida da Overpass: sem servidor extra, funciona offline depois do download.

## Decisao

Opcao 3 como fallback automatico:

- `TB_OSM_SOURCE=auto` (padrao): testa a Overpass (`/api/status`, 10 s); se nenhuma instancia responde, ou se o import pela Overpass falha com `OVERPASS_UNAVAILABLE`, usa o extrato.
- `TB_OSM_SOURCE=pbf` forca o extrato; `overpass` desliga o fallback.
- `apps/worker/py/osm_extract.py` gera JSON no formato `out body geom` da Overpass; `buildNetwork` e as regras de sentido nao mudam.
- Extratos ficam em `data/storage/pbf/<regiao>.osm.pbf`, renovados apos 30 dias.

## Consequencias

- Import funciona mesmo com a Overpass fora; primeira area de uma regiao nova custa o download (centenas de MB).
- Disco: ~1 GB por regiao grande do Brasil.
- `pnpm setup:sumo` instala tambem `osmium`.
- Proximo passo (P1): pre-processar o extrato por tiles para areas de qualquer tamanho em segundos.

## Como reverter

`TB_OSM_SOURCE=overpass`.
