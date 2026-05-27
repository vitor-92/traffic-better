# 04 - Simulador em Rust

## Objetivo

Criar um motor de simulacao inicial em Rust capaz de receber um grafo viario, gerar carros virtuais e calcular metricas de transito com alta performance e sem pausas de GC.

## Dependencias principais

- `axum`: servidor HTTP assincrono.
- `tokio`: runtime assincrono.
- `petgraph`: grafo direcionado com algoritmos prontos (Dijkstra, BFS).
- `rayon`: paralelismo de dados para atualizar agentes por passo de tempo.
- `serde` + `serde_json`: serializar e desserializar grafo, configuracoes e resultados.
- `rand`: geracao de numeros aleatorios com seed controlada.
- `gray_matter` ou parser proprio: extrair bloco YAML dos arquivos Markdown de perfis.

## Tarefas

- [ ] Criar projeto Rust com `cargo init`.
- [ ] Configurar `axum` com endpoint `/health`.
- [ ] Criar Dockerfile para o servico Rust.
- [ ] Definir contrato JSON entre web app e simulador.
- [ ] Criar endpoint `POST /simulations` para iniciar simulacao.
- [ ] Criar endpoint `GET /simulations/:id` para consultar status e resultado.
- [ ] Definir structs Rust para grafo, arestas, nos, veiculos e perfis.
- [ ] Modelar o grafo com `petgraph::DiGraph`.
- [ ] Implementar carregamento de perfis de motorista a partir de Markdown com bloco YAML.
- [ ] Validar soma percentual dos perfis de motorista na entrada.
- [ ] Gerar veiculos conforme periodo, volume e distribuicao de perfis.
- [ ] Definir estrategia inicial de origem e destino aleatorios dentro da regiao.
- [ ] Implementar calculo de rota com Dijkstra via `petgraph`.
- [ ] Implementar loop de simulacao em passos discretos de tempo.
- [ ] Aplicar `speedFactor`, `reactionTimeMs` e `minGapMeters` no comportamento dos veiculos.
- [ ] Paralelizar atualizacao dos agentes por passo com `rayon::par_iter`.
- [ ] Calcular capacidade e ocupacao por aresta.
- [ ] Calcular tempo medio de viagem, velocidade media, tempo parado e viagens concluidas.
- [ ] Gerar score final.
- [ ] Persistir resultado no MongoDB ou devolver JSON para a API web persistir.
- [ ] Criar testes unitarios para calculo de score e validacao de perfis.
- [ ] Criar benchmark basico com `cargo bench` para medir throughput de agentes por segundo.

## Criterios de Aceite

- [ ] Simulador compila e roda localmente.
- [ ] Simulador recebe um mapa pequeno e retorna resultado JSON.
- [ ] Perfis de motorista alteram metricas da simulacao.
- [ ] Mesma seed gera resultado reproduzivel.
- [ ] Simulacao invalida retorna erro claro com status HTTP adequado.
- [ ] Atualizacao de agentes usa rayon sem race conditions.
