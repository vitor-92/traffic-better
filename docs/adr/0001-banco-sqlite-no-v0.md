# 0001 - Banco: SQLite no v0, PostgreSQL + PostGIS no deploy

- Status: aceito
- Data: 2026-10-10
- Decisao relacionada: D1

## Contexto

- Objetivo imediato: v0 testavel localmente, ponta a ponta.
- Maquina de desenvolvimento: sem PostgreSQL instalado, Docker instalado mas daemon parado. Node 24 tem `node:sqlite` embutido (testado: funciona sem dependencia nativa).
- O que vai para o banco no v0 e pequeno: metadados de regiao, rede, proposta, demanda, jobs, resultados resumidos e ranking. Grafo e metricas por aresta ficam fora do banco (ADR 0004).
- MongoDB foi descartado como alvo: limite de 16 MB por documento, sem `migrate` no Prisma e dado central geoespacial/grafo.

## Opcoes consideradas

1. PostgreSQL + PostGIS desde ja: melhor alvo de producao; exige Docker rodando ou instalacao local. Atrito alto para testar o v0.
2. MongoDB Atlas (plano original): rede externa, limite de 16 MB, sem migrations.
3. SQLite via `node:sqlite`: zero dependencia, arquivo unico, transacoes, suficiente para um processo web + um worker.

## Decisao

SQLite (`node:sqlite`, modo WAL) no v0, acessado so pelo pacote `packages/db` com SQL simples. Alvo de deploy multiusuario: PostgreSQL + PostGIS, trocando apenas `packages/db`.

## Consequencias

- Roda com `pnpm dev` sem servico externo.
- Sem consultas espaciais no banco no v0: recortes espaciais acontecem no worker (TypeScript).
- Fila de jobs em tabela com lease (funciona igual no Postgres com `SKIP LOCKED`).
- Migrar quando: deploy com mais de um worker, ou mais de um host.

## Como reverter

Reimplementar as funcoes de `packages/db` para Postgres. Schema SQL e quase identico.
