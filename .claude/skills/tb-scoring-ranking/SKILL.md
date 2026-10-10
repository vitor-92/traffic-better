---
name: tb-scoring-ranking
description: Score e ranking do Traffic Better. Cobre formula de score relativa ao mapa original, pesos versionados, penalidades de realismo (acessibilidade, desvio, numero de mudancas, trafego de passagem), multiplas seeds com intervalo de confianca, cenarios oficiais por regiao, ranking e anti-abuso. Use quando o trabalho envolver pontuacao, score, ranking, leaderboard, comparar propostas, metricas de resultado exibidas ao usuario, ou proposta absurda ficando no topo.
---

# TB Scoring & Ranking

Dono de **transformar metricas brutas (`tb-simulation`) em score comparavel e ranking justo**.

## Principios

- Score e **melhoria relativa ao original** no mesmo cenario, mesma demanda, mesmas seeds.
- Calculado **sempre no servidor**, a partir do `SimulationResult` gravado. Nunca aceitar numero vindo do cliente.
- Versionado: `scoreVersion` (formula e pesos) + `engineVersion` (motor). Mudou um dos dois: novo ranking ou re-rodar entradas.
- Ranking so com **cenarios oficiais** (`ScenarioSet` da regiao). Simulacao livre mostra score, mas nao entra no ranking.

## Formula (scoreVersion 1)

Para cada cenario `c` do `ScenarioSet` e seed `s`, metricas onde menor e melhor:

```text
rel(m) = (base_m - prop_m) / base_m          # positivo = proposta melhor

ganho_cs = 0.40 * rel(atraso_total_veic_h)
         + 0.25 * rel(tempo_viagem_p90)
         + 0.15 * rel(tempo_parado_total)
         + 0.20 * (concluidas_prop - concluidas_base) / criadas

penal_c  = 1.00 * fracao_vertices_inacessiveis
         + 0.30 * max(0, desvio_medio_moradores - 0.10)
         + 0.10 * min(1, segmentos_alterados / 100)
         + 0.20 * max(0, rel_aumento(km_em_vias_locais))

score    = media_c( media_s(ganho_cs) - penal_c ) * 100
```

Detalhes de cada termo e da estatistica: [formula.md](references/formula.md).

## Robustez

- Rodada oficial: 5 seeds por cenario no minimo.
- Guardar media, desvio e IC 95%. Exibir `+8,2% (IC 6,9 a 9,5)`.
- Proposta so entra no ranking com melhoria significativa: limite inferior do IC > 0.
- Empate dentro do IC: desempate por menos segmentos alterados, depois por data.

## Ranking

- Chave: `(regionId, scenarioSetId, scoreVersion, engineVersion)`.
- Entrada guarda: proposta, autor, score, IC, metricas resumidas, links para rodadas (auditoria).
- Filtros: periodo (cenario individual), todos os cenarios (media).
- Proposta fork aparece com credito ao original.

## Anti-abuso

- Limite de rodadas oficiais por usuario/regiao/dia (definir com `tb-infra` por custo).
- Dedupe por hash dos overrides: mesma proposta de outro autor nao gera entrada nova.
- Topo do ranking passa por revisao (moderacao) antes de ficar publico.
- `fracao_vertices_inacessiveis > 0` com erro de validacao: proposta nem roda oficialmente.

## Exibir ao usuario

Score + IC, e sempre as metricas de apoio: atraso total, p50/p90 de tempo de viagem, viagens concluidas, km rodados, fila maxima. Heatmap de diferenca por aresta (proposta - original).
