# Modelos

## IDM (car-following, modo micro)

```text
dv/dt = a * [ 1 - (v / v0)^4 - (s* / s)^2 ]
s*    = s0 + max(0, v*T + v*dv / (2*sqrt(a*b)))
```

- `v` velocidade atual, `v0` desejada (limite da aresta * `speedFactor`), `s` distancia ao veiculo da frente, `dv = v - v_frente`.
- `T` headway, `s0` distancia minima, `a` aceleracao maxima, `b` desaceleracao confortavel.
- Integracao com passo fixo (0,5 s a 1 s), velocidade nunca negativa.
- Fim de aresta com vermelho/pare: tratar como veiculo parado virtual na linha de retencao.

Valores de referencia (ponto de partida, calibrar depois):

| Perfil | speedFactor | T (s) | s0 (m) | a (m/s2) | b (m/s2) | MOBIL p |
|--------|-------------|-------|--------|----------|----------|---------|
| cauteloso | 0.90 | 1.8 | 3.0 | 0.8 | 1.2 | 0.5 |
| normal | 1.00 | 1.4 | 2.0 | 1.2 | 1.8 | 0.3 |
| agressivo | 1.15 | 0.9 | 1.2 | 2.0 | 2.5 | 0.05 |

## MOBIL (troca de faixa)

Troca se for vantajosa e segura:

```text
incentivo:  (a_c' - a_c) + p * [(a_n' - a_n) + (a_o' - a_o)] > a_th
seguranca:  a_n' > -b_safe
```

`c` = veiculo, `n` = novo seguidor na faixa alvo, `o` = antigo seguidor, `'` = apos a troca. `p` = politeness. Tipico: `a_th = 0.1 m/s2`, `b_safe = 4 m/s2`.

## Modo meso (filas por aresta)

Modelo de fila tipo MATSim, barato para areas de 10 km:

- Cada aresta tem: tempo em fluxo livre `L / v`, capacidade de fluxo (veic/h, ~1800 por faixa em arterial, menos em local) e capacidade de armazenamento `L * faixas / 7,5 m`.
- Veiculo entra na fila da aresta; pode sair apos o tempo de fluxo livre se: e o primeiro da fila, a capacidade de fluxo do passo permite e a proxima aresta tem espaco de armazenamento.
- Cruzamento: semaforo limita a capacidade de saida pela fracao de verde; prioridade por hierarquia decide ordem entre arestas que disputam a mesma saida.
- Perfil de motorista afeta `v` desejada e escolha de rota; IDM nao se aplica.

## Atribuicao iterativa

1. Rotear todos pelo tempo de fluxo livre.
2. Simular; medir tempo medio por aresta e por faixa de horario.
3. Fracao (ex.: 10%, decrescente) re-roteia com os tempos medidos.
4. Repetir ate a mudanca no tempo total ficar abaixo de um limiar ou N iteracoes. Gravar N e a convergencia no resultado.
