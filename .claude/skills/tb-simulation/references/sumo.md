# Pipeline SUMO (ADR 0002)

Implementado em `apps/worker/src/sumo/` (`network.ts`, `simulate.ts`). Notas abaixo descrevem o desenho; o codigo e a fonte da verdade.

Gerar a rede SUMO **a partir do nosso grafo efetivo**, nao do OSM bruto. Assim overrides e regras de sentido sao exatamente os mesmos do mapa.

## Passos no worker

1. **Nodes** (`net.nod.xml`): um por vertice. `type="traffic_light"` para `control=traffic_signals`, `priority_stop`/`allway_stop` para `stop`, `priority` no resto. Coordenadas em metros por projecao local equiretangular em torno do centro da regiao (`makeLocalProjection`).
2. **Edges** (`net.edg.xml`): uma por aresta efetiva (`id` = `e0`, `e1`, ... mapeado do id da aresta, pois `:` e reservado no SUMO; `from`, `to`, `numLanes`, `speed` em m/s, `shape` com a geometria, `priority` pela classe de via). Mao dupla = duas edges; `spreadType="right"`.
3. **Conexoes proibidas**: restricoes `no_*` viram `<delete>` de conexao em `net.con.xml`; `only_*` viram a unica conexao permitida.
4. `netconvert --node-files net.nod.xml --edge-files net.edg.xml --connection-files net.con.xml --output-file net.net.xml` (deixar netconvert gerar junctions e programas de semaforo).
5. **Demanda**: para cada viagem (sorteada por `tb-demand` com a seed) gerar `<trip id from to depart type>`. Perfis viram `<vType>` Krauss (`sigma`, `tau`, `minGap`, `accel`, `decel`, `actionStepLength`, `impatience`, `jmDriveAfterRedTime`, `lc*`); `speedFactor` vai em cada `<trip>`.
6. **Roteamento**: A* na insercao + re-roteamento dinamico (`has.rerouting.device` por viagem conforme `reroutingProbability` do perfil, periodo 60 s). `duaIterate.py` (equilibrio) e P1.
7. **Rodar**: `sumo -n net.net.xml -r trips.xml --seed <seed> --begin 0 --end <dur> --tripinfo-output tripinfo.xml --additional-files edgedata.add.xml` (`edgeData` com `period` para metricas por aresta). `--mesosim` para modo meso.
8. **Converter** `tripinfo.xml` e `edgedata.xml` para `SimulationResult`, descartando viagens com `depart` antes do warm-up. Ids SUMO voltam para ids de aresta pelo mapa `fromSumo`.

## Cuidados

- Bugs do SUMO 1.28 medidos em Itatiba (manter ate testar versao nova):
  - `--routing-algorithm astar` + re-roteamento periodico: segfault. Usar dijkstra.
  - `--device.rerouting.period` > 0: segfault depois de teleporte. Re-roteamento so na partida.
- Retornos ligados no netconvert (sem `--no-turnarounds`): nosso grafo permite voltar pela via de mao dupla; sem isso surgem becos so no SUMO ("No route", ~5% de teleportes).
- `actionStepLength <= tau` em todo `vType`: com tau menor que o tempo de reacao o Krauss colide (411 colisoes -> 1).
- Origem/destino so no maior componente fortemente conexo (`makeEdgeResolver`).
- Nao usar `--device.rerouting.adaptation-interval 10`: os 'aplicativos' se amontoam no mesmo atalho (76 vs 2 teleportes; colapso da rede de 1 km caiu de ~6.500 para ~7.700+ veic/h com o padrao).
- Calibracao: alvo comparado com `mainRoadSpeedRatio` (por trecho de via principal, como a TomTom), nunca escolhe volume que trava (<97% concluidas ou >1% teleportes), rodadas em paralelo (1 km: 11 min -> 4 min).

- Fixar versao do SUMO na imagem Docker e gravar em `engineVersion` (ex.: `sumo-1.x+tb-0.3`).
- `--seed` explicito sempre. Validar determinismo como no motor proprio.
- Viagens teletransportadas (`--time-to-teleport`) contam como falha nas metricas; reportar a quantidade.
