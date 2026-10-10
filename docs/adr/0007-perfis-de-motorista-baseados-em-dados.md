# 0007 - Perfis de motorista baseados em dados

- Status: aceito
- Data: 2026-10-10

## Contexto

O usuario quer estilos de motorista variados e fundamentados em fatos do transito. Dados encontrados:

- Senatran: excesso de velocidade foi ~47% das multas em 2024 (40,7 mi de 86,4 mi) e ~46% em 2025. A faixa mais frequente e "ate 20% acima do limite".
- PRF (rodovias federais, 2024): excesso de velocidade ~90% das autuacoes, maioria ate 20% acima.
- Levantamento Zapay (1o tri 2024): avancar sinal vermelho e a 2a infracao mais comum (4,7% da amostra).
- Literatura de calibracao do IDM (NGSIM, estudos naturalisticos): o parametro que mais distingue estilos de motorista e o headway desejado (`T`); valores de referencia de Treiber e Kesting: `T` ~1,5 s, `a` ~0,73 m/s2, `b` ~1,67 m/s2, `s0` ~2 m.

## Decisao

Sete perfis em `profiles/*.md` (YAML validado), traduzidos para `vType` do SUMO com variacao individual (`speedDev`, `sigma`). Mix padrao calibrado para que ~45% dos veiculos tenham velocidade desejada acima do limite, a maioria ate +20%, e ~5% com tendencia a avancar sinal (`jmDriveAfterRedTime`):

| Perfil | Mix | Base |
|--------|-----|------|
| cauteloso | 15% | T alto, abaixo do limite |
| normal | 35% | parametros de referencia IDM |
| apressado | 25% | ate +15% do limite, T curto |
| agressivo | 8% | +25% do limite, T muito curto, avanca vermelho |
| iniciante/idoso | 7% | reacao lenta, aceleracao baixa |
| aplicativo (Waze/Uber) | 7% | re-roteamento frequente, levemente acima do limite |
| pesado (caminhao/onibus) | 3% | veiculo longo, aceleracao baixa |

Cada arquivo de perfil cita as fontes. O usuario pode mudar o mix por rodada; o ranking usa o mix padrao.

## Consequencias

- Resultados mais defensaveis e variados.
- Valores sao ponto de partida; calibracao por regiao com dados reais e P1.

## Como reverter

Editar os arquivos de `profiles/`. O schema e validado na carga.
