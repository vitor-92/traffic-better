---
name: tb-backend
description: Backend do Traffic Better. Cobre API (Next.js route handlers), modelo de dados, banco, jobs e fila para import OSM e simulacao, armazenamento de artefatos grandes em object storage, contratos tipados entre web e worker, validacao de entrada, autenticacao, autorizacao e rate limit. Use quando o trabalho envolver endpoint, API, Prisma, banco, MongoDB, Postgres/PostGIS, schema, job, fila, worker, status ou progresso de processamento, upload ou download de grafo/resultado, contrato JSON, Auth.js ou limite de uso.
---

# TB Backend

## Decisoes

Checar `docs/adr/` para D1 (banco), D3 (runtime do worker) e D4 (formato do grafo). Sem ADR: usar defaults do `tb-orchestrator` e avisar que e provisorio.

## Arquitetura

```text
Next.js route handlers  -> CRUD + criar job + ler status (rapido, sem trabalho pesado)
Banco                   -> metadados, propostas, demandas, jobs, resultados resumidos, ranking
Object storage (R2/S3)  -> grafos, resultados por aresta, replays (grandes)
Worker (fora da Vercel) -> import OSM, simulacao, recalculo de score
```

Route handler nunca chama Overpass, nunca simula, nunca devolve grafo inteiro: devolve URL assinada do artefato.

## Jobs

Fila simples no banco no MVP; Redis/BullMQ so com necessidade medida. Estados, lease e retry: [jobs.md](references/jobs.md).

- `POST /api/imports`, `POST /api/simulations` -> criam job, respondem `202` com `jobId`.
- `GET /api/jobs/:id` -> `{ status, progress: { done, total, label }, error?, resultUrl? }`.
- Idempotencia: `Idempotency-Key` ou hash da entrada; mesma entrada em andamento devolve o job existente.
- Import com rede ja existente para o mesmo `(areaHash, osmSnapshot, filterVersion)` devolve a rede pronta sem job.

## Contratos

- Fonte unica em `packages/contracts/` (JSON Schema). Rust gera/valida com `schemars`; TS gera tipos. Nunca escrever o mesmo tipo a mao nos dois lados.
- Mudanca incompativel = nova versao de contrato (`version`), worker aceita a anterior durante a transicao.

## Modelo de dados

Entidades e campos obrigatorios: [data-model.md](references/data-model.md). Regras:

- Nada grande inline (limite de 16 MB por documento no Mongo; linhas enormes no Postgres): grafo e metricas por aresta vao para storage com `url` + `hash`.
- Tudo que afeta resultado e gravado para reprodutibilidade: `networkHash`, `demandScenarioId` + `version`, perfis + percentuais, seeds, `engineVersion`, `scoreVersion`.

## Validacao e seguranca

- Zod em toda entrada da API; o worker revalida (nunca confia no web).
- Limites: area (raio <= 10 km ou poligono equivalente, <= 500 vertices), veiculos, duracao, numero de zonas/fluxos, percentuais somando 100.
- Rate limit por usuario e IP em rotas que criam job. Limite de jobs simultaneos por usuario: 1 import, 2 simulacoes.
- Autorizacao: so o autor edita proposta/demanda; ranking e pagina publica sao leitura.
- Score e metricas so vem do worker. Endpoint publico nunca aceita metrica.
- LGPD: guardar so nome, email e imagem; endpoint de exclusao de conta que anonimiza propostas.
- Erros com codigo estavel (`AREA_TOO_LARGE`, `INVALID_PROFILE_DISTRIBUTION`, `PROPOSAL_DISCONNECTED`) e mensagem em portugues.

## Testes

Teste de contrato (exemplos validados contra o schema nos dois lados), teste de transicao de estado do job, teste de lease expirado voltando para a fila.
