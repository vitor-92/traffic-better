'use client';

import 'maplibre-gl/dist/maplibre-gl.css';
import type { LonLat } from '@tb/core';
import type { ExpressionSpecification, Map as MLMap, MapMouseEvent, Popup } from 'maplibre-gl';
import { useEffect, useRef } from 'react';
import { circleBounds, emptyFC } from '@/lib/geo';
import { fmtNum, fmtSigned } from '@/lib/format';
import { createBaseMap, ensureArrow, fitBounds, maplibregl, onStyleReady, setSourceData } from '@/lib/map/common';
import type { StatsResult } from '@/lib/network/engine';

export type ResultMode = 'original' | 'proposta' | 'diferenca';

type Props = { center: LonLat; radiusM: number; stats: StatsResult | null; mode: ResultMode };

const isNum = (k: string): ExpressionSpecification => ['==', ['typeof', ['get', k]], 'number'];

const RATIO_COLOR: ExpressionSpecification = [
  'case',
  isNum('ratio'),
  ['interpolate', ['linear'], ['to-number', ['get', 'ratio'], 0], 0.2, '#b91c1c', 0.5, '#f59e0b', 0.8, '#84cc16', 1, '#15803d'],
  '#cbd5e1',
];
const DIFF_COLOR: ExpressionSpecification = [
  'case',
  isNum('diff'),
  ['interpolate', ['linear'], ['to-number', ['get', 'diff'], 0], -0.3, '#b91c1c', -0.1, '#f87171', 0, '#94a3b8', 0.1, '#4ade80', 0.3, '#15803d'],
  '#cbd5e1',
];
const WIDTH: ExpressionSpecification = ['interpolate', ['linear'], ['zoom'], 11, 1.5, 15, 4, 18, 8];

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export default function ResultMap({ center, radiusM, stats, mode }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const latest = useRef({ stats, mode });
  latest.current = { stats, mode };

  const dataFor = (s: StatsResult | null, m: ResultMode) => (!s ? emptyFC() : m === 'original' ? s.base : s.prop);

  useEffect(() => {
    const map = createBaseMap(ref.current!, { center, zoom: 14 });
    mapRef.current = map;
    fitBounds(map, circleBounds(center, radiusM), false);
    let popup: Popup | null = null;

    onStyleReady(map, () => {
      if (map.getSource('stats')) return;
      ensureArrow(map);
      const { stats: s, mode: m } = latest.current;
      map.addSource('stats', { type: 'geojson', data: dataFor(s, m), promoteId: 'id' });
      map.addLayer({
        id: 'stats-line',
        type: 'line',
        source: 'stats',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': m === 'diferenca' ? DIFF_COLOR : RATIO_COLOR, 'line-width': WIDTH },
      });
      // piora: tracejado branco por cima (nao depende so da cor)
      map.addLayer({
        id: 'stats-worse',
        type: 'line',
        source: 'stats',
        filter: ['all', isNum('diff'), ['<', ['to-number', ['get', 'diff'], 0], -0.05]],
        layout: { visibility: m === 'diferenca' ? 'visible' : 'none' },
        paint: { 'line-color': '#ffffff', 'line-width': 1.2, 'line-dasharray': [2, 2] },
      });
      map.addLayer({
        id: 'stats-arrows',
        type: 'symbol',
        source: 'stats',
        minzoom: 15,
        layout: {
          'symbol-placement': 'line',
          'symbol-spacing': 70,
          'icon-image': 'tb-arrow',
          'icon-size': 0.4,
          'icon-rotation-alignment': 'map',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
          'icon-keep-upright': false,
        },
        paint: { 'icon-color': '#0f172a' },
      });
      map.addLayer({ id: 'stats-hit', type: 'line', source: 'stats', paint: { 'line-width': 14, 'line-opacity': 0 } });
    });

    map.on('click', (e: MapMouseEvent) => {
      if (!map.getLayer('stats-hit')) return;
      const f = map.queryRenderedFeatures(e.point, { layers: ['stats-hit'] })[0];
      popup?.remove();
      if (!f) return;
      const p = f.properties as Record<string, unknown>;
      const num = (v: unknown) => (typeof v === 'number' ? v : null);
      const html = `
        <div style="font: 13px system-ui; min-width: 180px">
          <strong>${escapeHtml(String(p.name || 'Via sem nome'))}</strong><br/>
          Original: ${fmtNum(num(p.speedBase), 1)} km/h<br/>
          Proposta: ${fmtNum(num(p.speedProp), 1)} km/h<br/>
          Diferenca: ${fmtSigned(num(p.diff) == null ? null : num(p.diff)! * 100)}<br/>
          Limite: ${fmtNum(num(p.freeKmh))} km/h
        </div>`;
      popup = new maplibregl.Popup({ closeButton: true, maxWidth: '260px' }).setLngLat(e.lngLat).setHTML(html).addTo(map);
    });
    map.on('mousemove', (e) => {
      if (!map.getLayer('stats-hit')) return;
      const hit = map.queryRenderedFeatures(e.point, { layers: ['stats-hit'] }).length > 0;
      map.getCanvas().style.cursor = hit ? 'pointer' : '';
    });

    return () => {
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map?.getLayer('stats-line')) return;
    setSourceData(map, 'stats', dataFor(stats, mode));
    map.setPaintProperty('stats-line', 'line-color', mode === 'diferenca' ? DIFF_COLOR : RATIO_COLOR);
    map.setLayoutProperty('stats-worse', 'visibility', mode === 'diferenca' ? 'visible' : 'none');
  }, [stats, mode]);

  return <div ref={ref} className="h-full w-full" role="application" aria-label="Mapa de resultado por via" />;
}
