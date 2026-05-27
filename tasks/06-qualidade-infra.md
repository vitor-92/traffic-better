# 06 - Qualidade, Infra e Observabilidade

## Objetivo

Garantir que o produto seja testavel, monitoravel e barato de operar durante o MVP.

## Tarefas

- [ ] Configurar testes unitarios no frontend.
- [ ] Configurar testes unitarios no servico Rust com `cargo test`.
- [ ] Criar benchmark basico com `cargo bench` para medir throughput de agentes.
- [ ] Criar testes de integracao para fluxo de simulacao.
- [ ] Criar validadores de contrato JSON entre web e simulador.
- [ ] Configurar Sentry no frontend e backend web.
- [ ] Adicionar logs estruturados no simulador Rust com `tracing` e `tracing-subscriber`.
- [ ] Registrar tempo de execucao de cada simulacao.
- [ ] Definir limites de area, veiculos e duracao por usuario.
- [ ] Criar protecao contra abuso de chamadas a Overpass API.
- [ ] Configurar deploy do Next.js.
- [ ] Configurar deploy do servico Rust.
- [ ] Configurar secrets de producao.
- [ ] Criar documentacao de ambiente local.

## Criterios de Aceite

- [ ] Pipeline de testes roda localmente.
- [ ] Erros principais sao observaveis.
- [ ] Simulacoes possuem limites para controlar custo.
- [ ] Deploy inicial pode ser reproduzido a partir da documentacao.
