---
name: tb-infra
description: Infraestrutura e operacao do Traffic Better. Cobre monorepo (pnpm, turbo, cargo workspace), Docker e docker-compose local, CI no GitHub Actions, deploy do web e do worker, object storage, ambientes e secrets, observabilidade (tracing, OpenTelemetry, Sentry), limites de custo, politicas de uso de Overpass/Nominatim/tiles e licencas (ODbL, licenca do projeto). Use quando o trabalho envolver setup do repositorio, build, Dockerfile, compose, pipeline, deploy, Vercel, Fly.io, R2/S3, variaveis de ambiente, logs, metricas, custo, quota ou licenca.
---

# TB Infra

## Layout

Monorepo conforme layout alvo do `tb-orchestrator` (skill-map.md). `pnpm` workspaces + `turbo` para TS; `cargo` workspace para Rust. Versoes fixadas (`.nvmrc`, `rust-toolchain.toml`, lockfiles commitados).

## Ambiente local

`docker compose up` sobe tudo offline com a fixture de Itatiba:

| Servico | Imagem/fonte |
|---------|--------------|
| `db` | `postgis/postgis` ou `mongo` (D1) |
| `storage` | `minio/minio` (S3 local) |
| `worker` | build de `services/worker` (inclui SUMO se D2 = SUMO) |
| `web` | `pnpm dev` fora do compose (hot reload) |

```yaml
# docker-compose.yml (trecho; fixar tags de imagem ao criar)
services:
  db:
    image: postgis/postgis
    environment: { POSTGRES_PASSWORD: dev, POSTGRES_DB: traffic }
    ports: ["5432:5432"]
  storage:
    image: minio/minio
    command: server /data --console-address ":9001"
    ports: ["9000:9000", "9001:9001"]
  worker:
    build: ./services/worker
    env_file: .env
    depends_on: [db, storage]
```

`.env.example` versionado com todas as variaveis; `.env` no `.gitignore`. Script `pnpm setup` cria bucket, roda migrations e carrega fixture.

## CI (GitHub Actions)

Por PR: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `cargo fmt --check`, `cargo clippy -- -D warnings`, `cargo test`, validacao de contratos, build das imagens. Cache de pnpm e cargo (`Swatinem/rust-cache`). Noturno: benchmarks (`criterion`) e E2E Playwright. Esqueleto: [ci.md](references/ci.md).

## Deploy

| Parte | Onde | Nota |
|-------|------|------|
| Web | Vercel | preview por PR; so CRUD e criacao de job |
| Worker | Fly.io Machines (D3) | maquina por job ou pool pequeno; escala a zero |
| Banco | Neon/Supabase (PostGIS) ou Mongo Atlas (D1) | dev, staging e prod separados |
| Storage | Cloudflare R2 | sem custo de egress; grafos, resultados, PMTiles |
| Basemap | PMTiles no R2 + CDN (D5) | nao usar tiles publicos do OSM em producao |

Secrets so no provedor (Vercel, Fly, GitHub Actions). Nunca no repositorio.

## Observabilidade

- Rust: `tracing` + `tracing-subscriber` (JSON) + `tracing-opentelemetry`. Node: OpenTelemetry SDK.
- `traceId` gravado no job: liga request web -> job -> logs do worker.
- Sentry no web e no worker.
- Metricas por job: tiles buscados x cache hit, tempo de Overpass, tamanho do grafo, tempo de simulacao, memoria maxima, veiculos/s, custo estimado.

## Custo e limites

- Limites por usuario (imports/dia, rodadas oficiais/dia, jobs simultaneos) em config unica, lidos por `tb-backend`.
- Alerta quando custo diario estimado passar de um teto.
- Timeout duro por job (import 10 min, simulacao 30 min) e memoria maxima da maquina.

## Politicas e licencas

- Overpass/Nominatim: User-Agent com contato, cache, concorrencia baixa, respeitar `429`. Abuso bloqueia o IP do servidor inteiro.
- OSM e ODbL: atribuicao "© OpenStreetMap contributors" visivel; grafo e propostas publicos sao banco derivado e ficam sob ODbL. Refletir nos termos de uso.
- Licenca do codigo do projeto: definir via ADR (`tb-product`).
- LGPD: politica de privacidade e exclusao de conta.
