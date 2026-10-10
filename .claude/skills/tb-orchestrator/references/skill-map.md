# Mapa de skills

## Donos por area

| Skill | Dono de | Entrega |
|-------|---------|---------|
| `tb-product` | escopo, prioridade, criterios de aceite, ADRs, consistencia de `docs/` e `tasks/` | plano, ADR, task atualizada |
| `tb-osm-import` | Overpass/PBF, tiles, cache de tiles, regras de sentido e velocidade, montagem do grafo | `RoadNetwork` (vertices, segmentos, restricoes) |
| `tb-map-render` | MapLibre: sources, camadas, setas, offset, interacao de hover/clique, performance de render | camadas que desenham o grafo e o estado de edicao |
| `tb-proposal-editor` | overrides, undo/redo, grafo efetivo, validacao de conectividade, avisos | `MapProposal` valida + lista de avisos |
| `tb-demand` | zonas, pares OD, presets, geracao automatica de demanda | `DemandScenario` |
| `tb-simulation` | motor (SUMO ou Rust), modelos de motorista, roteamento, determinismo, metricas brutas | `SimulationResult` com metricas por rodada e por aresta |
| `tb-scoring-ranking` | formula de score, penalidades, cenarios oficiais, ranking, anti-abuso | score versionado + `RankingEntry` |
| `tb-backend` | API, jobs e fila, modelo de dados, storage, contratos, validacao, auth, rate limit | endpoints + schemas + jobs |
| `tb-frontend` | app Next.js: paginas, estado, fluxo de selecao de area, progresso de job, telas de resultado, UX, a11y | telas |
| `tb-infra` | monorepo, Docker, CI, deploy, ambientes, secrets, observabilidade, custo, licencas e politicas de uso | pipeline e ambiente reproduziveis |
| `tb-qa` | estrategia de teste, fixtures, golden tests, revisao com checklist | testes + relatorio de revisao |

## Dependencias

```text
tb-product (decisoes)
  -> tb-infra (esqueleto) -> tb-backend (contratos, jobs, storage)
       -> tb-osm-import -> tb-map-render -> tb-proposal-editor
                        -> tb-demand
            tb-proposal-editor + tb-demand -> tb-simulation -> tb-scoring-ranking
  tb-frontend consome tudo acima; tb-qa revisa cada etapa
```

## Roteamento por sintoma ou pedido

| Pedido | Partes |
|--------|--------|
| Setas no sentido errado | `tb-osm-import` (dado errado?) -> `tb-map-render` (desenho errado?) -> `tb-qa` |
| Carregar raio de 10 km | `tb-osm-import` (tiles, cache) + `tb-backend` (job, progresso) + `tb-frontend` (selecao, progresso) + `tb-infra` (worker) |
| Usuario inverter rua e salvar | `tb-proposal-editor` + `tb-map-render` + `tb-backend` (persistencia) |
| Usuario definir fluxo de carros | `tb-demand` + `tb-frontend` + `tb-backend` |
| Rodar simulacao | `tb-backend` (job) + `tb-simulation` + `tb-scoring-ranking` |
| Ranking estranho ou injusto | `tb-scoring-ranking` -> `tb-simulation` (determinismo, seeds) |
| Deploy, CI, custo | `tb-infra` |
| "O que fazer agora?" | `tb-product` |

## Layout do repositorio

```text
apps/web/                 tb-frontend (mapa -> tb-map-render, editor -> tb-proposal-editor), rotas /api -> tb-backend
apps/worker/              tb-backend (fila, main.ts) + tb-osm-import (overpass.ts, jobs/import.ts) + tb-simulation (sumo/, jobs/simulate.ts)
packages/core/            regras puras compartilhadas: osm/ (tb-osm-import), graph/ (tb-proposal-editor), demand.ts (tb-demand),
                          profiles.ts e score.ts (tb-simulation / tb-scoring-ranking), contracts.ts (tb-backend)
packages/db/              tb-backend (SQLite, storage, fila, loadProfiles)
profiles/                 tb-simulation (perfis de motorista)
docs/, docs/adr/, tasks/  tb-product
```
