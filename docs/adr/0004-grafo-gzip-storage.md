# 0004 - Formato e armazenamento do grafo

- Status: aceito
- Data: 2026-10-10
- Decisao relacionada: D4

## Contexto

Raio de 10 km gera dezenas de MB de grafo. Nao cabe em linha de banco nem em resposta de Vercel Function. Precisa de identidade estavel (hash) para reprodutibilidade de simulacao e ranking.

## Decisao

- `RoadNetwork` em JSON (formato `version: 1` do `tb-osm-import`), comprimido com gzip.
- Gravado em `data/storage/networks/<networkHash>.json.gz`. `networkHash` = sha256 do JSON canonico.
- Acesso so por `packages/db` (`storage.put/get`), para trocar por S3/R2 sem tocar no resto.
- Cache de tiles OSM em `data/storage/osm-tiles/`.

## Consequencias

- Web serve o grafo com `Content-Encoding: gzip` direto do arquivo.
- `data/` fica fora do git.

## Como reverter

Implementar `storage` sobre S3/R2.
