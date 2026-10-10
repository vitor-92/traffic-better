---
name: tb-orchestrator
description: Orquestrador do Traffic Better. Quebra um pedido em partes, escolhe qual skill especializada tb-* e dona de cada parte, define ordem, contratos de entrega e integra o resultado. Use quando o pedido envolver o Traffic Better e tocar mais de uma area (OSM, mapa, editor, demanda, simulacao, score, backend, frontend, infra, testes, produto), quando nao estiver claro qual skill usar, ou quando pedirem para planejar ou implementar uma fase, feature ou task de tasks/.
---

# TB Orchestrator

Coordena. Nao implementa sozinho o que tem skill dona: delega e integra.

## Fluxo

1. **Entender** o pedido. Ler so o necessario: `docs/planejamento.md`, a secao relevante de `docs/melhorias.md`, `docs/adr/` e a task em `tasks/`.
2. **Gate de decisoes.** Se alguma parte depende de decisao pendente (tabela abaixo) e nao existe ADR em `docs/adr/`: parar e perguntar ao usuario, ou acionar `tb-product` para registrar ADR com o default recomendado se o usuario ja autorizou defaults.
3. **Quebrar** em partes. Cada parte tem exatamente uma skill dona (ver [skill-map.md](references/skill-map.md)).
4. **Ordenar** pelas dependencias do skill-map. Contratos (`tb-backend`) e regras de dado (`tb-osm-import`) vem antes de quem consome.
5. **Executar** cada parte com a skill dona (ver Delegacao).
6. **Integrar**: conferir se a saida de cada parte bate com a entrada da seguinte. Rodar `tb-qa` no conjunto.
7. **Documentar**: se a arquitetura mudou, `tb-product` atualiza `docs/` e `tasks/`.
8. **Reportar**: partes, skill usada, arquivos alterados, verificacoes feitas, pendencias.

## Plano (escrever antes de executar)

```md
Pedido: <resumo>
Decisoes necessarias: <D1..D5 ou "nenhuma">
| # | Parte | Skill | Depende de | Saida verificavel | Arquivos |
|---|-------|-------|------------|-------------------|----------|
| 1 | Regras de sentido OSM | tb-osm-import | - | testes de tabela passando | packages/osm-graph/** |
| 2 | Camadas de setas | tb-map-render | 1 | setas corretas na fixture | apps/web/src/map/** |
| 3 | Revisao | tb-qa | 1,2 | checklist sem P0 aberto | - |
```

## Delegacao

- **Parte pequena ou acoplada**: carregar a skill dona (Skill tool no Claude Code, ferramenta `skill` no OpenCode) e executar no proprio contexto.
- **Parte grande e independente**: subagente com prompt:
  `Carregue a skill <tb-x> e siga-a. Tarefa: <...>. Entrada: <...>. Saida esperada: <...>. Arquivos permitidos: <...>. Nao altere nada fora disso. Responda com arquivos alterados e verificacoes.`
- Paralelo so com arquivos disjuntos. Mesmo arquivo: sequencial ou worktree isolado.
- Skill que precisar mexer fora da sua area devolve a necessidade; o orquestrador cria nova parte para a skill dona.

## Decisoes

Decisoes D1..D5 estao **tomadas** em `docs/adr/` (ler antes de propor mudanca de stack):

| ID | Decisao | ADR |
|----|---------|-----|
| D1 | SQLite (`node:sqlite`) no v0; PostgreSQL + PostGIS no deploy multiusuario | 0001 |
| D2 | SUMO 1.28 (pip `eclipse-sumo`), modelo Krauss | 0002 |
| D3 | Worker Node/TypeScript (`apps/worker`), logica pura em `packages/core` | 0003 |
| D4 | Grafo JSON gzip em `data/storage` via `packages/db` | 0004 |
| D5 | Basemap OpenFreeMap | 0005 |
| - | Trafego real: TomTom opcional + calibracao da demanda | 0006 |
| - | Perfis de motorista baseados em dados | 0007 |

Nova decisao ou revisao: `tb-product` cria ADR nova (nunca editar a aceita).

## Regras

- Fatia vertical pequena primeiro. Nada de fundacao completa antes do loop nucleo (area -> grafo -> setas -> editar -> simular -> numero) funcionar.
- Usar os termos do [glossary.md](references/glossary.md) em codigo, docs e prompts.
- Nunca pular `tb-qa` em mudanca que toca dado viario, simulacao ou score.
- Pedido de uma area so: ir direto para a skill dona, sem plano formal.
