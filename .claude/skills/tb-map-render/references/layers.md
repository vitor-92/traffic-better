# Camadas MapLibre de referencia

```ts
import type { Map } from 'maplibre-gl';

export function arrowImage(size = 32): ImageData {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#000';
  ctx.beginPath(); // aponta para a DIREITA (+X)
  ctx.moveTo(size * 0.2, size * 0.2);
  ctx.lineTo(size * 0.85, size * 0.5);
  ctx.lineTo(size * 0.2, size * 0.8);
  ctx.closePath();
  ctx.fill();
  return ctx.getImageData(0, 0, size, size);
}

// ['zoom'] so pode ser entrada de interpolate/step no topo da expressao;
// o estado (hover) entra nas saidas
const hover = ['boolean', ['feature-state', 'hover'], false];
const lineWidth = ['interpolate', ['linear'], ['zoom'], 12, ['case', hover, 2, 1], 18, ['case', hover, 10, 6]];

export function addRoadLayers(map: Map, edges: GeoJSON.FeatureCollection, closed: GeoJSON.FeatureCollection) {
  if (!map.hasImage('arrow')) map.addImage('arrow', arrowImage(), { sdf: true });

  map.addSource('edges', { type: 'geojson', data: edges, promoteId: 'id' });
  // segmento 'closed' nao gera aresta; vem de source propria com a geometria do segmento
  map.addSource('closed-segments', { type: 'geojson', data: closed, promoteId: 'segmentId' });

  map.addLayer({
    id: 'closed-line',
    type: 'line',
    source: 'closed-segments',
    paint: { 'line-color': '#dc2626', 'line-width': 3, 'line-dasharray': [1, 1.5] },
  });

  map.addLayer({
    id: 'edges-line',
    type: 'line',
    source: 'edges',
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': [
        'case',
        ['boolean', ['feature-state', 'selected'], false], '#f97316',
        ['get', 'edited'], '#16a34a',
        ['get', 'twoWay'], '#64748b',
        '#2563eb',
      ],
      'line-width': lineWidth,
    },
  });

  map.addLayer({
    id: 'edges-edited-dash',
    type: 'line',
    source: 'edges',
    filter: ['==', ['get', 'edited'], true],
    paint: { 'line-color': '#ffffff', 'line-width': 1, 'line-dasharray': [2, 2] },
  });

  map.addLayer({
    id: 'edges-arrows',
    type: 'symbol',
    source: 'edges',
    minzoom: 15,
    layout: {
      'symbol-placement': 'line',
      'symbol-spacing': 60,
      'icon-image': 'arrow',
      'icon-size': ['interpolate', ['linear'], ['zoom'], 15, 0.35, 19, 0.7],
      'icon-rotation-alignment': 'map',
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
      'icon-keep-upright': false,
    },
    paint: { 'icon-color': '#0f172a' },
  });

  // area de clique larga e invisivel
  map.addLayer({
    id: 'edges-hit',
    type: 'line',
    source: 'edges',
    paint: { 'line-width': 14, 'line-opacity': 0 },
  });
}

export function wireInteraction(map: Map, onSelect: (segmentId: string) => void) {
  let hovered: string | number | undefined;
  map.on('mousemove', 'edges-hit', (e) => {
    const f = e.features?.[0];
    if (hovered !== undefined) map.setFeatureState({ source: 'edges', id: hovered }, { hover: false });
    hovered = f?.id;
    if (hovered !== undefined) map.setFeatureState({ source: 'edges', id: hovered }, { hover: true });
    map.getCanvas().style.cursor = f ? 'pointer' : '';
  });
  map.on('mouseleave', 'edges-hit', () => {
    if (hovered !== undefined) map.setFeatureState({ source: 'edges', id: hovered }, { hover: false });
    hovered = undefined;
    map.getCanvas().style.cursor = '';
  });
  map.on('click', 'edges-hit', (e) => {
    const seg = e.features?.[0]?.properties?.segmentId;
    if (seg) onSelect(seg);
  });
}

// setStyle() apaga imagens e camadas customizadas
// map.on('style.load', () => addRoadLayers(map, currentEdges, currentClosed));
// Segmentos 'closed' tambem precisam de hit layer propria para o usuario conseguir reabrir.
```

## Deslocamento de mao dupla (no worker)

```ts
import lineOffset from '@turf/line-offset';

// deslocar para a DIREITA do sentido de trafego; conferir o sinal num caso conhecido
const OFFSET_M = 4;
const shifted = props.twoWay ? lineOffset(feature, OFFSET_M / 1000, { units: 'kilometers' }) : feature;
```

Em zoom baixo o deslocamento fixo em metros some; tudo bem, setas so aparecem a partir do zoom 15.
