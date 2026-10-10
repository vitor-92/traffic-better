# 0005 - Basemap: OpenFreeMap no v0

- Status: aceito
- Data: 2026-10-10
- Decisao relacionada: D5

## Contexto

Tiles publicos do OSM (`tile.openstreetmap.org`) proibem uso pesado em aplicacoes. Provedores comerciais exigem chave. PMTiles proprio exige gerar e hospedar o arquivo.

## Decisao

v0 usa o estilo `https://tiles.openfreemap.org/styles/positron` (OpenFreeMap: gratuito, sem chave, vetorial, compativel com MapLibre). URL configuravel por `NEXT_PUBLIC_BASEMAP_STYLE`.

## Consequencias

- Zero configuracao para testar.
- Dependencia de servico gratuito de terceiros; para producao, PMTiles proprio (Protomaps) em object storage.

## Como reverter

Trocar a variavel de ambiente.
