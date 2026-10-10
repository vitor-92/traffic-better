'use client';

import * as maplibregl from 'maplibre-gl';
import type { Map as MLMap } from 'maplibre-gl';

export const BASEMAP_STYLE = process.env.NEXT_PUBLIC_BASEMAP_STYLE || 'https://tiles.openfreemap.org/styles/positron';

export const COLORS = {
  oneWay: '#2563eb',
  twoWay: '#64748b',
  edited: '#16a34a',
  selected: '#f97316',
  flagged: '#f59e0b',
  closed: '#dc2626',
  error: '#dc2626',
  warning: '#d97706',
} as const;

let workerUrlSet = false;

/** Mapa base com atribuicao do OSM sempre visivel (nao compacta). */
export function createBaseMap(container: HTMLElement, opts: { center?: [number, number]; zoom?: number } = {}): MLMap {
  if (!workerUrlSet) {
    // MapLibre 6 carrega o worker de arquivo separado; copiado para /public no predev/prebuild.
    maplibregl.setWorkerUrl('/maplibre-gl-worker.mjs');
    workerUrlSet = true;
  }
  const map = new maplibregl.Map({
    container,
    style: BASEMAP_STYLE,
    center: opts.center ?? [-46.84, -23.0],
    zoom: opts.zoom ?? 12,
    attributionControl: false,
  });
  map.addControl(
    new maplibregl.AttributionControl({ compact: false, customAttribution: '© OpenStreetMap contributors' }),
    'bottom-right',
  );
  map.addControl(new maplibregl.NavigationControl({ showCompass: true, visualizePitch: false }), 'top-right');
  map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left');
  return map;
}

/** Seta desenhada apontando para a DIREITA (+X): a colocacao em linha alinha X com o sentido. */
export function arrowImage(size = 32): ImageData {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#000';
  ctx.beginPath();
  ctx.moveTo(size * 0.2, size * 0.2);
  ctx.lineTo(size * 0.85, size * 0.5);
  ctx.lineTo(size * 0.2, size * 0.8);
  ctx.closePath();
  ctx.fill();
  return ctx.getImageData(0, 0, size, size);
}

export function ensureArrow(map: MLMap) {
  if (!map.hasImage('tb-arrow')) map.addImage('tb-arrow', arrowImage(), { sdf: true });
}

/** Executa quando o estilo estiver pronto e de novo a cada troca de estilo (setStyle apaga camadas). */
export function onStyleReady(map: MLMap, fn: () => void) {
  if (map.isStyleLoaded()) fn();
  map.on('style.load', fn);
}

export function setSourceData(map: MLMap, id: string, data: GeoJSON.FeatureCollection) {
  const src = map.getSource(id) as maplibregl.GeoJSONSource | undefined;
  src?.setData(data);
}

export function fitBounds(map: MLMap, b: [[number, number], [number, number]], animate = true) {
  map.fitBounds(b, { padding: 40, animate, duration: animate ? 600 : 0 });
}

export { maplibregl };
