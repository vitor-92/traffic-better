# 01 - Fundacao

## Objetivo

Criar a base tecnica do projeto para permitir desenvolvimento consistente do frontend, backend web, banco e servico de simulacao.

## Tarefas

- [ ] Definir estrutura do repositorio: monorepo com `apps/web`, `services/simulator` e `packages/shared`, ou estrutura simples inicial.
- [ ] Criar aplicacao Next.js com TypeScript.
- [ ] Configurar Tailwind CSS.
- [ ] Configurar lint, formatacao e scripts de desenvolvimento.
- [ ] Configurar Prisma com MongoDB Atlas.
- [ ] Criar schema inicial do Prisma.
- [ ] Configurar variaveis de ambiente.
- [ ] Configurar autenticacao com Auth.js ou alternativa equivalente.
- [ ] Criar layout base da aplicacao.
- [ ] Criar navegacao inicial: mapa, simulacoes, ranking e perfil.
- [ ] Criar servico Rust com endpoint `/health` usando axum.
- [ ] Criar Dockerfile para o servico Rust.
- [ ] Criar `docker-compose.yml` local se for necessario rodar dependencias locais.

## Criterios de Aceite

- [ ] Aplicacao web roda localmente.
- [ ] Banco conecta com sucesso.
- [ ] Usuario consegue autenticar ou usar modo local temporario.
- [ ] Servico Rust responde health check.
- [ ] Scripts principais documentados no README raiz.
