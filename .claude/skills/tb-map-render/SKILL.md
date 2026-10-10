---
name: tb-map-render
description: Renderizacao do grafo viario do Traffic Better com MapLibre GL JS. Cobre sources e camadas de linha e seta, sentido visual, mao dupla com deslocamento, cores por estado, hover e selecao com feature-state, performance por zoom, tiles vetoriais e basemap. Use quando o trabalho envolver MapLibre, setas apontando errado ou sumindo, desenho de vias, camadas, estilo do mapa, clique em via, ou mapa lento com muitas vias.
---

# TB Map Render

Dono de **desenhar**. Nao interpreta tags OSM nem decide sentido: recebe arestas prontas (`tb-osm-import`) e o grafo efetivo (`tb-proposal-editor`).

## Modelo de dados para o mapa

Uma feature GeoJSON por **aresta dirigida**, com geometria no sentido de trafego:

```ts
type EdgeFeatureProps = {
  id: string;          // seg:...:f | seg:...:b
  segmentId: string;
  twoWay: boolean;     // segmento tem os dois sentidos
  highway: string;
  edited: boolean;     // tem override
  flagged: boolean;    // flags de qualidade de dado
};
```

Regra central: **a seta segue a ordem das coordenadas**. Nada de `icon-rotate` condicional por sentido.

## Regras

- Icone da seta desenhado apontando para a **direita** (+X). Line placement alinha o eixo X com a linha.
- Seta como `icon-image`, nunca texto (`text-keep-upright` padrao `true` vira o glifo). Setar `icon-keep-upright: false` explicito.
- Mao dupla: duas features, geometria deslocada para a direita do sentido (Brasil). Deslocar a geometria no worker (`@turf/line-offset`, conferir o sinal com caso conhecido) para linha e seta ficarem alinhadas. `line-offset` so como fallback (simbolo nao acompanha).
- `promoteId: 'id'` + `feature-state` para hover/selecao. Nunca recriar source a cada interacao.
- `map.setStyle()` apaga imagens e camadas: readicionar em `style.load`.
- Camada de hit invisivel e larga para clique/touch.
- Mudanca de override: atualizar so as features do segmento (diff/`updateData` quando disponivel; senao `setData` com debounce).
- Atribuicao "© OpenStreetMap contributors" sempre visivel.
- Coordenadas `[lon, lat]`. Se a linha aparece no lugar errado, suspeitar de ordem trocada no dado (avisar `tb-osm-import`).

## Cores e legenda

| Estado | Cor | Extra |
|--------|-----|-------|
| Mao unica | azul `#2563eb` | seta |
| Mao dupla | cinza `#64748b` | duas linhas deslocadas, setas opostas |
| Editado | verde `#16a34a` | tracejado (nao depender so de cor) |
| Selecionado | laranja `#f97316` | via `feature-state` |
| Dado suspeito | amarelo `#f59e0b` | icone de alerta no painel |
| Bloqueado (`closed`) | vermelho `#dc2626` | tracejado, sem seta |

## Performance

| Tamanho | Estrategia |
|---------|-----------|
| ate ~3 km | GeoJSON unico, parse em Web Worker |
| ate 10 km | GeoJSON por tile z13 carregado conforme viewport, ou vector tiles |
| 10 km+ / producao | MVT/PMTiles gerado do grafo, servido por CDN |

`minzoom` por classe: arteriais 12, coletoras 14, locais e setas 15. Coordenadas com 6 casas.

## Codigo de referencia

Camadas, imagem da seta e hit layer: [layers.md](references/layers.md).

## Checklist de bug de seta

1. Seta perpendicular -> icone desenhado para cima.
2. Metade invertida -> seta em texto ou `keep-upright`.
3. Via especifica invertida -> geometria nao invertida para `:b` (bug de dado, `tb-osm-import`).
4. Rotatoria sem seta ou mao dupla -> sentido implicito ignorado (`tb-osm-import`).
5. Setas somem apos trocar estilo -> faltou readicionar em `style.load`.
6. Setas faltando -> colisao (`icon-allow-overlap`, `icon-ignore-placement`) ou `minzoom`.
