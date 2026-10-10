# Determinismo e paralelismo (motor Rust)

## Problema

`rayon::par_iter` atualizando agentes que escrevem ocupacao de aresta compartilhada gera corrida (com `unsafe`/atomicos) ou resultado dependente da ordem das threads.

## Padrao em duas fases por passo

```rust
// Fase 1: paralelo por agente, so leitura do estado anterior (imutavel).
let intents: Vec<Intent> = agents
    .par_iter()
    .map(|a| a.decide(&prev_state, &network, rng_for(seed, a.id, step)))
    .collect();

// Fase 2: agrupar intencoes por aresta e resolver cada aresta em ordem deterministica.
// Paralelo por aresta: cada aresta e dona do seu estado.
let mut by_edge = group_by_edge(&intents); // Vec<Vec<Intent>> indexado por edge idx
by_edge.par_iter_mut().for_each(|queue| {
    queue.sort_unstable_by_key(|i| (i.arrival_order, i.agent_id));
});
let next_state = apply(&prev_state, &by_edge);
```

## RNG

- Nunca um RNG global compartilhado entre threads.
- RNG por agente e passo derivado da seed: `ChaCha8Rng::seed_from_u64(hash(seed, agent_id, step))` ou `SplitMix64`. O resultado nao depende de quantas threads rodam nem da ordem.
- Sorteio de origem/destino e perfis: RNG proprio derivado de `(seed, "demand")`, antes da simulacao.

## Outras fontes de nao-determinismo

- Iterar `HashMap`/`HashSet`: usar `Vec` indexado, `BTreeMap` ou `IndexMap`.
- Soma de `f64` em paralelo (ordem muda o arredondamento): reduzir em ordem fixa ou usar inteiros (ms, mm) nos acumuladores.
- Desempate em fila de prioridade (Dijkstra): incluir id no criterio.

## Teste

```rust
#[test]
fn deterministic_across_threads() {
    let input = fixture_small();
    let one = rayon::ThreadPoolBuilder::new().num_threads(1).build().unwrap()
        .install(|| run(&input, 42));
    let many = rayon::ThreadPoolBuilder::new().num_threads(8).build().unwrap()
        .install(|| run(&input, 42));
    assert_eq!(one.hash(), many.hash());
}
```
