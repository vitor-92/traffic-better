---
name: tb-simulation
description: Motor de simulacao de trafego do Traffic Better. Cobre contrato de entrada e saida, SUMO no worker ou motor Rust proprio (sim-core), modelos de motorista IDM e MOBIL, perfis de motorista, controle de cruzamento, roteamento e re-roteamento, modo microscopico x mesoscopico, determinismo com rayon e seeds, warm-up e metricas brutas. Use quando o trabalho envolver simulacao, simulador, Rust, petgraph, rayon, SUMO, carros virtuais, perfis de motorista, semaforos, rotas, congestionamento ou resultado nao reproduzivel.
---

# TB Simulation

Dono de **rodar a rede com a demanda e produzir metricas brutas**. Score e ranking sao de `tb-scoring-ranking`.

## Decisao D2

Decidido na ADR 0002: **SUMO 1.28 no worker, modelo Krauss** (sigma da a imperfeicao por perfil). Motor Rust proprio e P2, validado contra o SUMO. Codigo: `apps/worker/src/sumo/`. O contrato abaixo vale para qualquer motor.

## Contrato

Entrada (`SimulationInput`): `networkHash` + grafo efetivo (`effectiveEdges` de `tb-proposal-editor`), `DemandScenario` (versao exata), perfis de motorista com percentuais (soma 100), `durationMinutes`, `warmupMinutes`, `seeds[]`, `mode: 'micro' | 'meso'`.

Saida (`SimulationResult`), por seed:

- Viagens: criadas, concluidas, abortadas (sem rota), em rede ao final.
- Tempo de viagem: media, p50, p90. Atraso total (veiculo-hora acima do tempo em fluxo livre).
- Tempo parado total, velocidade media, km rodados.
- Por aresta: fluxo, velocidade media, ocupacao maxima, fila maxima.
- `engineVersion`, `networkHash`, `demandVersion`, `seed`, `durationMs` real, hash do resultado.

Metricas so contam viagens que **comecaram depois do warm-up**.

## Regras

- **Determinismo**: mesma entrada + seed = mesmo hash de resultado, independente do numero de threads. Ver [determinism.md](references/determinism.md).
- **Controle de cruzamento no MVP**: semaforo de tempo fixo em `control=traffic_signals`, `stop`/`give_way` do OSM, senao prioridade por hierarquia de via. Respeitar `restrictions`.
- **Re-roteamento**: atribuicao iterativa (N iteracoes, fracao re-roteia com tempos atualizados) ou re-roteamento dinamico. Rota fixa por Dijkstra no inicio distorce a comparacao.
- **Escala**: `micro` ate ~3 km de raio; `meso` (filas por aresta) para ate 10 km. Mesmo contrato.
- **Roteamento rapido**: A* ou Contraction Hierarchies (`fast_paths`); cache de rota por par de arestas origem/destino.
- **Conservacao**: criadas = concluidas + abortadas + em rede. Violou = bug.
- Nucleo sem IO: `sim-core` nao conhece HTTP, banco ou storage; `sim-service`/worker faz IO.
- Sem alocacao dentro do loop de passo; estruturas pre-alocadas, indices numericos (nao strings) no loop.
- Validar entrada com erro claro: percentuais, limites de veiculos e duracao, grafo vazio, zona sem aresta.

## Perfis de motorista

Sete perfis em `profiles/*.md` (ADR 0007, mix padrao calibrado com dados de infracoes da Senatran/PRF). Bloco YAML validado por `DriverProfileSchema` (`packages/core/src/profiles.ts`); perfil invalido = erro, nunca default silencioso. Campos mapeiam 1:1 para `vType` SUMO:

```yaml
id: apressado
defaultShare: 25          # % no mix padrao (soma 100)
speedFactor: 1.1          # velocidade desejada = limite * fator (sorteado por veiculo com speedDev)
sigma: 0.4                # imperfeicao (Krauss)
tauS: 0.9                 # headway desejado
minGapM: 2.0
accel: 3.0
decel: 5.0
actionStepS: 1.0          # tempo de reacao
driveAfterRedS: -1        # >= 0: avanca o vermelho ate N s
reroutingProbability: 0.15 # fracao que refaz rota (app)
```

Perfil, fator de velocidade e app de rota sao sorteados por viagem com o RNG da seed (`assignDrivers`): identicos entre original e proposta.

Equacoes, valores tipicos e modelo meso: [models.md](references/models.md). Pipeline SUMO: [sumo.md](references/sumo.md).

## Testes obrigatorios

Determinismo (1 x N threads), conservacao (proptest), rede de 2 rotas onde a mais curta congestiona e parte migra, perfil agressivo muda metricas na direcao esperada, benchmark `criterion` em 1/3/10 km.
