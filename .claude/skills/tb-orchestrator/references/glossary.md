# Glossario

Usar estes termos em codigo, docs, commits e prompts para subagentes.

| Termo | Codigo | Significado |
|-------|--------|-------------|
| Way | `wayId` | Linha do OSM. O sentido "forward" e a ordem do array `nodes`. Nunca e unidade de edicao. |
| Vertice | `vertex` | Node OSM que e ponta de way, cruzamento (usado por 2+ ways) ou controle (semaforo, pare). ID `n{osmNodeId}`. |
| Segmento | `segment` | Trecho de uma way entre dois vertices consecutivos. Unidade de edicao. ID `seg:{wayId}:{fromNode}:{toNode}` na ordem da way. |
| Aresta | `edge` | Sentido trafegavel de um segmento. Unidade de simulacao. ID `{segmentId}:f` ou `{segmentId}:b`. A geometria segue o sentido de trafego. |
| Rede base | `RoadNetwork` | Grafo importado de um snapshot OSM com uma versao de filtro. Imutavel. |
| Snapshot OSM | `osmSnapshot` | Data/versao dos dados OSM usados. Garante reprodutibilidade. |
| Tile | `tile` | Bloco slippy map (`z/x/y`, z13 por padrao) usado para buscar e cachear OSM. |
| Override | `edgeOverride` | Mudanca de um segmento: `forward`, `backward`, `both`, `closed`, relativo a ordem da way. |
| Proposta | `MapProposal` | Rede base + lista de overrides. Guarda so as diferencas. |
| Grafo efetivo | `effectiveGraph` | Rede base com overrides aplicados. Funcao pura, nunca persistido como fonte. |
| Zona | `zone` | Poligono de origem/destino de viagens. |
| Demanda | `DemandScenario` | Pares OD com volume por periodo. Compartilhada entre original e proposta. |
| Perfil de motorista | `driverProfile` | Conjunto de parametros de comportamento (IDM/MOBIL + rota). |
| Rodada | `Simulation` | Execucao de proposta + demanda + perfis + seeds + versao do motor. |
| Cenario oficial | `ScenarioSet` | Conjunto fixo de demandas/periodos por regiao usado no ranking. |
| Score | `score` | Melhoria relativa ao original no mesmo cenario, com `scoreVersion`. |
| Avisos | `warnings` | Problemas detectados na proposta (ilhamento, beco sem saida). |
| Flags | `flags` | Marcas de qualidade de dado (`speed-estimated`, `link-without-oneway`, `reversible`). |
