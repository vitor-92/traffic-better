# 0006 - Comparacao com trafego real e calibracao da demanda

- Status: aceito
- Data: 2026-10-10

## Contexto

Objetivo do produto: o usuario de qualquer cidade compara a simulacao com o trafego real. Fontes avaliadas:

- Uber Movement: descontinuado.
- Dados de contagem de prefeituras: existem para poucas cidades, formatos diferentes.
- APIs comerciais de trafego (Google, HERE, TomTom): cobrem qualquer cidade. TomTom Traffic Flow Segment Data devolve `currentSpeed` e `freeFlowSpeed` do trecho mais proximo de um ponto, com plano gratuito (2.500 requisicoes nao-tile por dia no Freemium, sujeito a mudanca anunciada pela TomTom).
- Sem dado real nenhum, a unica referencia e o proprio cenario "original" simulado.

## Decisao

1. **Baseline**: toda regiao tem uma rodada do mapa original ("trafego atual simulado"). Toda proposta e comparada com ela (score relativo).
2. **Trafego real (opcional)**: com `TOMTOM_API_KEY`, o worker amostra ate 40 segmentos principais da regiao (ponto medio), consulta Flow Segment Data e grava `realSpeedKmh`, `freeFlowKmh` e horario. A UI compara velocidade simulada x real por segmento e mostra o erro (MAPE).
3. **Calibracao**: o volume de veiculos da demanda automatica e ajustado para que a razao `velocidade / velocidade livre` media simulada na baseline se aproxime da razao real medida (com TomTom) ou, sem chave, de um alvo padrao configuravel (`0.65` no pico, valor tipico de area urbana congestionada; ajustavel por regiao).
4. Toda tela de resultado indica a fonte da referencia: "TomTom (medido em <data/hora>)" ou "alvo padrao (sem dado real)".

## Consequencias

- Funciona em qualquer cidade sem chave; fica melhor com chave.
- Sem chave, a comparacao "real" e so de calibracao, e a UI deixa isso explicito.
- Custo controlado: 40 requisicoes por import de regiao.

## Como reverter

Fonte de trafego real e um modulo (`apps/worker/src/real-traffic/`); trocar provedor nao muda o resto.
