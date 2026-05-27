# Time de Agentes do Traffic Better

Esta pasta configura agentes locais do OpenCode para o projeto Traffic Better.

## Como usar

- Use `/traffic <pedido>` para acionar o orquestrador do projeto.
- Use `@traffic-orchestrator` no chat para trocar para o orquestrador principal.
- Use um especialista direto quando o pedido for muito especifico, por exemplo `@traffic-simulation-engineer` para o simulador Rust.

## Orquestrador

- `traffic-orchestrator`: agente primario. Coordena produto, frontend, backend, mapas, simulacao, dados, QA e infra.

## Especialistas

- `traffic-product-planner`: MVP, regras de negocio, score, ranking, jornadas e priorizacao.
- `traffic-map-osm-engineer`: MapLibre, OpenStreetMap, Overpass API, geometrias e grafo viario.
- `traffic-frontend-engineer`: Next.js, UI, editor de mapa e integracao com APIs.
- `traffic-backend-engineer`: APIs Next.js, Prisma, MongoDB Atlas, Auth.js e integracao com simulador.
- `traffic-simulation-engineer`: Rust, axum, petgraph, rayon, perfis de motoristas e metricas.
- `traffic-data-ranking-engineer`: modelo de dados, resultados, score e ranking.
- `traffic-qa-reviewer`: revisao de bugs, riscos, testes e consistencia.
- `traffic-infra-engineer`: Docker, deploy, filas, observabilidade e limites de custo.

## Observacao

O OpenCode carrega configuracoes apenas na inicializacao. Depois de alterar `opencode.json` ou arquivos em `.opencode/`, reinicie o OpenCode para aplicar as mudancas.
