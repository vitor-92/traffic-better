'use client';

import 'maplibre-gl/dist/maplibre-gl.css';
import type { LonLat } from '@tb/core';
import type { ExpressionSpecification, Map as MLMap, MapMouseEvent } from 'maplibre-gl';
import { useEffect, useRef } from 'react';
import { circleBounds, emptyFC } from '@/lib/geo';
import { COLORS, createBaseMap, ensureArrow, fitBounds, onStyleReady, setSourceData } from '@/lib/map/common';
import type { RenderResult } from '@/lib/network/engine';
import type { Tool } from '@/lib/editor/store';

type Props = {
  center: LonLat;
  radiusM: number;
  render: RenderResult | null;
  problems: GeoJSON.FeatureCollection;
  selectedIds: string[];
  selEnds: GeoJSON.FeatureCollection;
  zones: GeoJSON.FeatureCollection;
  flows: GeoJSON.FeatureCollection;
  tool: Tool;
  focus: { bounds: [LonLat, LonLat]; key: number } | null;
  onSegmentClick: (segmentId: string | null) => void;
  onMapClick: (p: LonLat) => void;
};

// ['zoom'] so pode entrar no topo de interpolate/step; estado entra nas saidas
const hover: ExpressionSpecification = ['boolean', ['feature-state', 'hover'], false];
const selected: ExpressionSpecification = ['boolean', ['feature-state', 'selected'], false];
const lineWidth: ExpressionSpecification = [
  'interpolate', ['linear'], ['zoom'],
  11, ['case', selected, 3, hover, 2.5, 1.2],
  15, ['case', selected, 6, hover, 5, 3],
  18, ['case', selected, 11, hover, 10, 7],
];
const lineColor: ExpressionSpecification = [
  'case',
  selected, COLORS.selected,
  ['boolean', ['get', 'edited'], false], COLORS.edited,
  ['boolean', ['get', 'twoWay'], false], COLORS.twoWay,
  COLORS.oneWay,
];
const MAJOR: ExpressionSpecification = ['>=', ['get', 'rank'], 3];
const MINOR: ExpressionSpecification = ['<', ['get', 'rank'], 3];
const HIT_LAYERS = ['edges-hit-major', 'edges-hit-minor', 'closed-hit'];

function addLayers(map: MLMap, data: { render: RenderResult | null; problems: GeoJSON.FeatureCollection; selEnds: GeoJSON.FeatureCollection; zones: GeoJSON.FeatureCollection; flows: GeoJSON.FeatureCollection }) {
  if (map.getSource('edges')) return;
  ensureArrow(map);

  map.addSource('zones', { type: 'geojson', data: data.zones });
  map.addSource('flows', { type: 'geojson', data: data.flows });
  map.addSource('edges', { type: 'geojson', data: data.render?.edges ?? emptyFC(), promoteId: 'id' });
  // segmento fechado nao gera aresta: source propria com a geometria do segmento
  map.addSource('closed', { type: 'geojson', data: data.render?.closed ?? emptyFC(), promoteId: 'segmentId' });
  map.addSource('problems', { type: 'geojson', data: data.problems });
  map.addSource('sel-ends', { type: 'geojson', data: data.selEnds });

  map.addLayer({ id: 'zones-fill', type: 'fill', source: 'zones', paint: { 'fill-color': '#7c3aed', 'fill-opacity': 0.12 } });
  map.addLayer({ id: 'zones-line', type: 'line', source: 'zones', paint: { 'line-color': '#7c3aed', 'line-width': 2 } });

  map.addLayer({
    id: 'closed-line',
    type: 'line',
    source: 'closed',
    layout: { 'line-cap': 'butt' },
    paint: {
      'line-color': ['case', selected, COLORS.selected, COLORS.closed],
      'line-width': lineWidth,
      'line-dasharray': [1, 1.2],
    },
  });

  for (const [id, filter, minzoom] of [
    ['edges-line-major', MAJOR, 0],
    ['edges-line-minor', MINOR, 13],
  ] as const) {
    map.addLayer({
      id,
      type: 'line',
      source: 'edges',
      minzoom,
      filter,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': lineColor, 'line-width': lineWidth },
    });
  }

  // editado: tracejado branco por cima (estado nao depende so da cor)
  map.addLayer({
    id: 'edges-edited-dash',
    type: 'line',
    source: 'edges',
    filter: ['==', ['get', 'edited'], true],
    paint: { 'line-color': '#ffffff', 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 0.8, 18, 2.5], 'line-dasharray': [2, 2] },
  });

  map.addLayer({
    id: 'edges-arrows',
    type: 'symbol',
    source: 'edges',
    minzoom: 15,
    layout: {
      'symbol-placement': 'line',
      'symbol-spacing': 60,
      'icon-image': 'tb-arrow',
      'icon-size': ['interpolate', ['linear'], ['zoom'], 15, 0.35, 19, 0.75],
      'icon-rotation-alignment': 'map',
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
      'icon-keep-upright': false,
    },
    paint: { 'icon-color': '#0f172a' },
  });

  map.addLayer({
    id: 'flows-line',
    type: 'line',
    source: 'flows',
    paint: { 'line-color': '#7c3aed', 'line-width': 3, 'line-dasharray': [3, 2] },
  });
  map.addLayer({
    id: 'flows-arrows',
    type: 'symbol',
    source: 'flows',
    layout: {
      'symbol-placement': 'line',
      'symbol-spacing': 90,
      'icon-image': 'tb-arrow',
      'icon-size': 0.6,
      'icon-rotation-alignment': 'map',
      'icon-allow-overlap': true,
      'icon-keep-upright': false,
    },
    paint: { 'icon-color': '#7c3aed' },
  });

  map.addLayer({
    id: 'problems-halo',
    type: 'circle',
    source: 'problems',
    paint: {
      'circle-radius': 14,
      'circle-color': ['match', ['get', 'severity'], 'error', COLORS.error, COLORS.warning],
      'circle-opacity': 0.18,
    },
  });
  map.addLayer({
    id: 'problems-dot',
    type: 'circle',
    source: 'problems',
    paint: {
      'circle-radius': 6,
      'circle-color': '#ffffff',
      'circle-stroke-width': 3,
      'circle-stroke-color': ['match', ['get', 'severity'], 'error', COLORS.error, COLORS.warning],
    },
  });

  map.addLayer({
    id: 'sel-ends-dot',
    type: 'circle',
    source: 'sel-ends',
    paint: { 'circle-radius': 9, 'circle-color': '#0f172a', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 },
  });
  map.addLayer({
    id: 'sel-ends-label',
    type: 'symbol',
    source: 'sel-ends',
    layout: {
      'text-field': ['get', 'label'],
      'text-font': ['Noto Sans Regular'],
      'text-size': 12,
      'text-allow-overlap': true,
      'text-ignore-placement': true,
    },
    paint: { 'text-color': '#ffffff' },
  });

  // areas de clique largas e invisiveis (por ultimo = por cima)
  map.addLayer({ id: 'edges-hit-major', type: 'line', source: 'edges', filter: MAJOR, paint: { 'line-width': 16, 'line-opacity': 0 } });
  map.addLayer({ id: 'edges-hit-minor', type: 'line', source: 'edges', minzoom: 13, filter: MINOR, paint: { 'line-width': 16, 'line-opacity': 0 } });
  map.addLayer({ id: 'closed-hit', type: 'line', source: 'closed', paint: { 'line-width': 16, 'line-opacity': 0 } });
}

export default function EditorMap(props: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;
  const selectedRef = useRef<string[]>([]);

  const applySelection = (map: MLMap, ids: string[]) => {
    for (const s of selectedRef.current) {
      map.setFeatureState({ source: 'edges', id: `${s}:f` }, { selected: false });
      map.setFeatureState({ source: 'edges', id: `${s}:b` }, { selected: false });
      map.setFeatureState({ source: 'closed', id: s }, { selected: false });
    }
    for (const s of ids) {
      map.setFeatureState({ source: 'edges', id: `${s}:f` }, { selected: true });
      map.setFeatureState({ source: 'edges', id: `${s}:b` }, { selected: true });
      map.setFeatureState({ source: 'closed', id: s }, { selected: true });
    }
    selectedRef.current = ids;
  };

  useEffect(() => {
    const p = propsRef.current;
    const map = createBaseMap(ref.current!, { center: p.center, zoom: 14 });
    mapRef.current = map;
    fitBounds(map, circleBounds(p.center, p.radiusM), false);

    onStyleReady(map, () => {
      const cur = propsRef.current;
      addLayers(map, cur);
      selectedRef.current = [];
      applySelection(map, cur.selectedIds);
    });

    let hovered: string | number | undefined;
    const clearHover = () => {
      if (hovered !== undefined) map.setFeatureState({ source: 'edges', id: hovered }, { hover: false });
      hovered = undefined;
    };
    const onMove = (e: MapMouseEvent) => {
      if (!map.getLayer('edges-hit-major')) return;
      const tool = propsRef.current.tool;
      const f = map.queryRenderedFeatures(e.point, { layers: HIT_LAYERS })[0];
      const id = f?.source === 'edges' ? f.id : undefined;
      if (id !== hovered) {
        clearHover();
        hovered = id;
        if (id !== undefined) map.setFeatureState({ source: 'edges', id }, { hover: true });
      }
      map.getCanvas().style.cursor = tool !== 'select' ? 'crosshair' : f ? 'pointer' : '';
    };
    const onClick = (e: MapMouseEvent) => {
      const cur = propsRef.current;
      if (cur.tool !== 'select') {
        cur.onMapClick([e.lngLat.lng, e.lngLat.lat]);
        return;
      }
      if (!map.getLayer('edges-hit-major')) return;
      // pequena caixa em volta do toque: facilita no celular
      const pad = 6;
      const f = map.queryRenderedFeatures(
        [
          [e.point.x - pad, e.point.y - pad],
          [e.point.x + pad, e.point.y + pad],
        ],
        { layers: HIT_LAYERS },
      )[0];
      const seg = f?.properties?.segmentId as string | undefined;
      cur.onSegmentClick(seg ?? null);
    };
    map.on('mousemove', onMove);
    map.on('mouseout', clearHover);
    map.on('click', onClick);
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.getSource('edges') || !props.render) return;
    // setData da colecao inteira (vinda pronta do worker). Para redes grandes, trocar por
    // updateData com diff so dos segmentos alterados.
    setSourceData(map, 'edges', props.render.edges);
    setSourceData(map, 'closed', props.render.closed);
    const ids = selectedRef.current;
    selectedRef.current = [];
    applySelection(map, ids);
  }, [props.render]);

  useEffect(() => {
    const map = mapRef.current;
    if (map?.getSource('edges')) applySelection(map, props.selectedIds);
  }, [props.selectedIds]);

  useEffect(() => {
    const map = mapRef.current;
    if (map?.getSource('problems')) setSourceData(map, 'problems', props.problems);
  }, [props.problems]);

  useEffect(() => {
    const map = mapRef.current;
    if (map?.getSource('sel-ends')) setSourceData(map, 'sel-ends', props.selEnds);
  }, [props.selEnds]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map?.getSource('zones')) return;
    setSourceData(map, 'zones', props.zones);
    setSourceData(map, 'flows', props.flows);
  }, [props.zones, props.flows]);

  useEffect(() => {
    const map = mapRef.current;
    if (map && props.focus) map.fitBounds(props.focus.bounds, { padding: 80, maxZoom: 17, duration: 600 });
  }, [props.focus]);

  useEffect(() => {
    const map = mapRef.current;
    if (map) map.getCanvas().style.cursor = props.tool !== 'select' ? 'crosshair' : '';
  }, [props.tool]);

  return (
    <div
      ref={ref}
      className="h-full w-full"
      role="application"
      aria-label="Mapa da rede viaria. Clique em uma via para seleciona-la."
    />
  );
}
