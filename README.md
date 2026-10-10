# Traffic Better

Plataforma colaborativa para simular e comparar propostas de organizacao do transito urbano. Qualquer pessoa escolhe uma area de qualquer cidade, muda o sentido das ruas, desenha seus proprios fluxos de carros, simula com motoristas de estilos variados e compara com o mapa atual. As melhores propostas entram num ranking por regiao.

## Como funciona

1. **Area**: o usuario escolhe centro e raio (ate 10 km). O worker busca as vias no OpenStreetMap em blocos (com cache), monta o grafo e calibra o volume de carros.
2. **Proposta**: no mapa, o usuario inverte, abre ou fecha trechos de rua. A validacao avisa na hora se alguma rua ficou ilhada.
3. **Demanda**: trafego de fundo calibrado (modelo gravitacional) mais fluxos que o usuario desenha (origem -> destino, veiculos/hora).
4. **Simulacao**: [Eclipse SUMO](https://eclipse.dev/sumo/) roda o mapa original e a proposta com as mesmas viagens e seeds, com 7 perfis de motorista baseados em dados de infracoes (Senatran/PRF).
5. **Resultado**: score relativo ao original com intervalo de confianca, metricas (atraso, p90, tempo parado, km), mapa de diferenca e comparacao com trafego real (TomTom, se houver chave).
6. **Ranking**: so rodadas no cenario oficial (trafego de fundo padrao, mix padrao, 5 seeds, versao atual do motor) entram, para serem comparaveis.

Decisoes de arquitetura: [`docs/adr/`](docs/adr/). Revisao e backlog de melhorias: [`docs/melhorias.md`](docs/melhorias.md).

## Requisitos

- Node 24+ e pnpm 9
- Python 3.10+ (so para instalar os binarios do SUMO e o pyosmium)
- Internet (OpenStreetMap/Overpass e basemap OpenFreeMap)

## Rodando localmente

```bash
pnpm install
pnpm setup:sumo          # cria .venv e instala eclipse-sumo 1.28 e pyosmium (binarios prontos)
cp .env.example .env     # opcional: TOMTOM_API_KEY para comparar com trafego real
pnpm dev                 # web em http://localhost:3000 + worker
```

`pnpm dev` sobe os dois processos. Para rodar separado: `pnpm dev:web` e `pnpm dev:worker`.

Dados (SQLite, grafos, cache de OSM, resultados) ficam em `data/` (fora do git). Para comecar do zero, apague `data/`.

Vias vem da Overpass (por blocos, com cache). Se a Overpass estiver fora do ar, o worker baixa o extrato regional da Geofabrik (ex.: Sudeste, ~820 MB, uma vez por mes) e extrai a area localmente. `TB_OSM_SOURCE=pbf` forca o extrato.

## Testando o v0 (roteiro)

1. Abra http://localhost:3000, busque "Itatiba, SP" (ou qualquer cidade), clique no centro e escolha raio de 1 km.
2. Clique em **Importar area** e acompanhe o progresso. 1 km leva ~30-50 s; 10 km leva ~10 min na primeira vez (download do mapa + calibracao).
3. Na regiao: aproxime o zoom para ver as setas. Clique numa rua e mude o sentido. Veja os avisos de validacao.
4. Opcional: crie um fluxo (origem -> destino) e ajuste o mix de motoristas.
5. Clique em **Simular**. Ao terminar, veja o score, a comparacao original x proposta e o mapa de diferenca.
6. Abra o **Ranking** da regiao.

Sem interface: `pnpm --filter @tb/worker smoke -23.0058 -46.8389 1000` importa a area, cria uma proposta e simula, imprimindo o resultado.

## Estrutura

```text
apps/web        Next.js: mapa, editor, resultados, ranking, API
apps/worker     fila de jobs: import OSM, calibracao, simulacao SUMO, score
packages/core   regras puras compartilhadas (sentido das vias, grafo, validacao, demanda, perfis, score, contratos)
packages/db     SQLite + storage de arquivos + fila de jobs
profiles        perfis de motorista (YAML dentro de Markdown, com fontes)
docs/adr        decisoes de arquitetura
.claude/skills  skills de agente por area (tb-orchestrator delega para as demais)
```

## Testes

```bash
pnpm test        # core (regras de sentido, grafo, validacao, demanda, score), db (fila, ranking) e worker (SUMO real)
pnpm typecheck
```

## Licencas e atribuicao

Dados de vias © OpenStreetMap contributors, sob ODbL. Grafos e propostas derivados sao banco de dados derivado e seguem a ODbL. SUMO e EPL-2.0.
