'use client';

import 'maplibre-gl/dist/maplibre-gl.css';
import type { LonLat } from '@tb/core';
import type { Map as MLMap } from 'maplibre-gl';
import { useEffect, useRef } from 'react';
import { circleBounds, circlePolygon, emptyFC } from '@/lib/geo';
import { createBaseMap, fitBounds, onStyleReady, setSourceData } from '@/lib/map/common';

type Props = {
  center: LonLat | null;
  radiusM: number;
  existing: { id: string; name: string; center: LonLat; radiusM: number }[];
  flyTo: { center: LonLat; key: number } | null;
  onPick: (p: LonLat) => void;
};

function areaData(center: LonLat | null, radiusM: number): GeoJSON.FeatureCollection {
  if (!center) return emptyFC();
  return {
    type: 'FeatureCollection',
    features: [
      { type: 'Feature', properties: {}, geometry: circlePolygon(center, radiusM) },
      { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: center } },
    ],
  };
}

export default function AreaMap({ center, radiusM, existing, flyTo, onPick }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const pickRef = useRef(onPick);
  pickRef.current = onPick;
  const latest = useRef({ center, radiusM, existing });
  latest.current = { center, radiusM, existing };

  useEffect(() => {
    const map = createBaseMap(ref.current!, { zoom: 4, center: [-47.9, -15.8] });
    mapRef.current = map;
    map.getCanvas().style.cursor = 'crosshair';
    onStyleReady(map, () => {
      if (map.getSource('area')) return;
      map.addSource('existing', { type: 'geojson', data: existingData(latest.current.existing) });
      map.addLayer({
        id: 'existing-line',
        type: 'line',
        source: 'existing',
        paint: { 'line-color': '#475569', 'line-width': 1.5, 'line-dasharray': [2, 2] },
      });
      map.addSource('area', { type: 'geojson', data: areaData(latest.current.center, latest.current.radiusM) });
      map.addLayer({
        id: 'area-fill',
        type: 'fill',
        source: 'area',
        filter: ['==', ['geometry-type'], 'Polygon'],
        paint: { 'fill-color': '#2563eb', 'fill-opacity': 0.12 },
      });
      map.addLayer({
        id: 'area-line',
        type: 'line',
        source: 'area',
        filter: ['==', ['geometry-type'], 'Polygon'],
        paint: { 'line-color': '#1d4ed8', 'line-width': 2 },
      });
      map.addLayer({
        id: 'area-center',
        type: 'circle',
        source: 'area',
        filter: ['==', ['geometry-type'], 'Point'],
        paint: { 'circle-radius': 6, 'circle-color': '#1d4ed8', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 },
      });
    });
    map.on('click', (e) => pickRef.current([e.lngLat.lng, e.lngLat.lat]));
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (map) setSourceData(map, 'area', areaData(center, radiusM));
  }, [center, radiusM]);

  useEffect(() => {
    const map = mapRef.current;
    if (map) setSourceData(map, 'existing', existingData(existing));
  }, [existing]);

  useEffect(() => {
    const map = mapRef.current;
    if (map && flyTo) fitBounds(map, circleBounds(flyTo.center, Math.max(radiusM, 800)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flyTo]);

  return (
    <div
      ref={ref}
      className="h-full w-full"
      role="application"
      aria-label="Mapa: clique para definir o centro da area a importar"
    />
  );
}

function existingData(list: Props['existing']): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: list.map((r) => ({ type: 'Feature', properties: { id: r.id, name: r.name }, geometry: circlePolygon(r.center, r.radiusM, 48) })),
  };
}
