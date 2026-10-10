# Formula do score: definicoes

## Metricas de ganho

| Metrica | Definicao |
|---------|-----------|
| `atraso_total_veic_h` | Soma por viagem concluida de `(tempo_real - tempo_fluxo_livre_da_rota)`, em horas. Viagens que nao terminaram contam ate o fim da simulacao. |
| `tempo_viagem_p90` | Percentil 90 do tempo de viagem das viagens concluidas apos o warm-up. |
| `tempo_parado_total` | Soma do tempo com velocidade < 1 m/s. |
| `concluidas` | Viagens que chegaram ao destino dentro da duracao. |

`base_m == 0` (rede sem atraso): `rel = 0` para evitar divisao por zero.

## Penalidades

| Penalidade | Definicao |
|------------|-----------|
| `fracao_vertices_inacessiveis` | Vertices do maior componente original que ficaram fora do componente principal da proposta (de `tb-proposal-editor`). |
| `desvio_medio_moradores` | Para uma amostra fixa de pares (vertice residencial -> vertices de saida da regiao), aumento medio relativo da distancia minima. Tolerancia de 10%. |
| `segmentos_alterados` | Numero de overrides. Proxy de custo de sinalizacao. |
| `km_em_vias_locais` | km rodados em `residential` e `living_street`. Aumento = trafego de passagem em bairro. |

## Estatistica

- Por cenario: `g_c = media_s(ganho_cs)`, `sd_c`, `n` seeds.
- Score agregado: media de `g_c - penal_c` sobre os cenarios.
- IC 95% por bootstrap sobre as seeds (pareado: mesma seed na base e na proposta) ou `t` de Student com `n - 1` graus.
- Rodadas pareadas: a diferenca e calculada seed a seed, o que reduz muito a variancia.

## Mudando a formula

1. Nova `scoreVersion`, pesos em arquivo de config versionado, nunca hardcoded espalhado.
2. Recalcular o ranking a partir dos `SimulationResult` gravados (nao precisa re-simular se o motor nao mudou).
3. Registrar ADR (`tb-product`).
