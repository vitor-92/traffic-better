# 0003 - Runtime de import e simulacao: worker Node/TypeScript

- Status: aceito
- Data: 2026-10-10
- Decisao relacionada: D3

## Contexto

- Import OSM e simulacao nao cabem em Vercel Functions (resposta ~4,5 MB, tempo limitado).
- As regras de sentido (`carAccess`), `edgesOf`, `effectiveEdges` e a validacao de conectividade precisam rodar no navegador (editor) e no servidor. Uma linguagem so evita duas implementacoes divergentes.
- SUMO (ADR 0002) e chamado como processo; a linguagem do worker nao importa para ele.

## Decisao

Worker em Node 24 + TypeScript (`apps/worker`), executado com `tsx`. Logica pura compartilhada em `packages/core` (usada pelo web e pelo worker). Jobs lidos da tabela `jobs` (ADR 0001).

## Consequencias

- Um so codigo para regras de grafo.
- Para deploy: imagem com Node + Python + `eclipse-sumo`. Fly Machines ou VPS.

## Como reverter

Trocar o worker por Rust exige portar `packages/core` com os mesmos testes de tabela.
