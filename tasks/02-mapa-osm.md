# 02 - Mapa e OpenStreetMap

## Objetivo

Permitir que o usuario selecione uma regiao no mapa e carregue vias reais com seus sentidos originais.

## Tarefas

- [ ] Integrar MapLibre GL JS no Next.js.
- [ ] Criar tela principal do mapa.
- [ ] Adicionar busca ou navegacao manual por cidade.
- [ ] Implementar selecao de regiao por retangulo.
- [ ] Salvar poligono da regiao selecionada.
- [ ] Criar cliente para consultar Overpass API.
- [ ] Buscar `ways` e `nodes` de vias dentro da area.
- [ ] Filtrar tipos de via relevantes com tag `highway`.
- [ ] Interpretar tags `oneway`, `maxspeed`, `lanes` e `name`.
- [ ] Converter dados OSM em grafo interno.
- [ ] Armazenar grafo no MongoDB.
- [ ] Renderizar vias no mapa com setas de direcao.
- [ ] Diferenciar visualmente mao unica, mao dupla e sentido desconhecido.
- [ ] Implementar cache por regiao para evitar chamadas repetidas a Overpass API.

## Criterios de Aceite

- [ ] Usuario consegue selecionar uma area.
- [ ] Sistema carrega vias reais da area.
- [ ] Sentidos das vias aparecem visualmente no mapa.
- [ ] Dados importados ficam persistidos.
- [ ] Recarregar a pagina preserva a regiao e as vias.
