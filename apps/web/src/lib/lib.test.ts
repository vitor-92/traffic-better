import { haversineM, OFFICIAL_SEEDS, type RoadNetwork, type RunMetrics } from '@tb/core';
import { describe, expect, it } from 'vitest';
import { isOfficialScenario, mixSum, sameMix } from './editor/derive';
import { fmtDuration, fmtSigned, importEstimate, progressPct, relChange } from './format';
import { circlePolygon } from './geo';
import { renderEdges } from './network/engine';
import { metricRows } from './result';

describe('format', () => {
  it('formata em pt-BR', () => {
    expect(fmtSigned(12.345)).toBe('+12,3%');
    expect(fmtSigned(-4)).toBe('−4,0%');
    expect(fmtDuration(45)).toBe('45 s');
    expect(fmtDuration(245)).toBe('4 min 05 s');
    expect(importEstimate(25)).toBe('cerca de 2 min');
    expect(progressPct(18, 25)).toBe(72);
    expect(progressPct(1, 0)).toBe(0);
    expect(relChange(0, 1)).toBeNull();
  });
});

describe('circlePolygon', () => {
  it('pontos a distancia do raio, anel fechado, [lon, lat]', () => {
    const c: [number, number] = [-46.84, -23.0];
    const ring = circlePolygon(c, 1000, 32).coordinates[0];
    expect(ring[0]).toEqual(ring[ring.length - 1]);
    for (const p of ring) expect(Math.abs(haversineM(c, p as [number, number]) - 1000)).toBeLessThan(2);
  });
});

describe('mix e cenario oficial', () => {
  it('soma e igualdade', () => {
    expect(mixSum({ a: 33.3, b: 66.7 })).toBe(100);
    expect(sameMix({ a: 10, b: 90 }, { b: 90, a: 10 })).toBe(true);
    expect(sameMix({ a: 10 }, { a: 10, b: 0.1 })).toBe(false);
  });
  it('so mix padrao + fundo 1 + sem fluxos + OFFICIAL_SEEDS seeds e oficial (mesma regra do worker)', () => {
    const demand = { backgroundScale: 1, flows: [] };
    const seeds = OFFICIAL_SEEDS;
    expect(isOfficialScenario({ mixIsDefault: true, demand, seeds })).toBe(true);
    expect(isOfficialScenario({ mixIsDefault: true, demand, seeds: seeds - 1 })).toBe(false);
    expect(isOfficialScenario({ mixIsDefault: true, demand, seeds: seeds + 1 })).toBe(false);
    expect(isOfficialScenario({ mixIsDefault: false, demand, seeds })).toBe(false);
    expect(isOfficialScenario({ mixIsDefault: true, demand: { ...demand, backgroundScale: 1.2 }, seeds })).toBe(false);
  });
});

describe('renderEdges', () => {
  const net: RoadNetwork = {
    version: 1,
    osmSnapshot: 't',
    filterVersion: 'car-v1',
    bbox: [0, 0, 0.01, 0.01],
    center: [0.005, 0.005],
    radiusM: 500,
    vertices: [
      { id: 'n1', lon: 0, lat: 0, control: 'none' },
      { id: 'n2', lon: 0.01, lat: 0, control: 'none' },
    ],
    segments: [
      {
        id: 'seg:1:n1:n2', wayId: 1, from: 'n1', to: 'n2',
        geometry: [[0, 0], [0.01, 0]], lengthM: 1113, highway: 'residential', name: 'Rua A',
        maxspeedKmh: { forward: 40, backward: 40 }, lanes: { forward: 1, backward: 1 },
        access: { forward: true, backward: true }, flags: [],
      },
    ],
    restrictions: [],
  };

  it('mao dupla: duas features deslocadas para a direita do sentido', () => {
    const { edges, closed } = renderEdges(net, {});
    expect(closed.features).toHaveLength(0);
    const [f, b] = edges.features;
    const fc = (f.geometry as GeoJSON.LineString).coordinates;
    const bc = (b.geometry as GeoJSON.LineString).coordinates;
    // f vai para leste: direita = sul (lat negativa); b vai para oeste: direita = norte
    expect(fc[0][1]).toBeLessThan(0);
    expect(bc[0][1]).toBeGreaterThan(0);
    expect(fc[0][0]).toBeLessThan(fc[1][0]); // sentido de trafego preservado
    expect(bc[0][0]).toBeGreaterThan(bc[1][0]);
    expect(f.properties).toMatchObject({ id: 'seg:1:n1:n2:f', twoWay: true, edited: false });
  });

  it('override: mao unica editada e fechado em source propria', () => {
    const one = renderEdges(net, { 'seg:1:n1:n2': 'backward' });
    expect(one.edges.features).toHaveLength(1);
    expect(one.edges.features[0].properties).toMatchObject({ id: 'seg:1:n1:n2:b', twoWay: false, edited: true });
    const cl = renderEdges(net, { 'seg:1:n1:n2': 'closed' });
    expect(cl.edges.features).toHaveLength(0);
    expect(cl.closed.features[0].properties).toMatchObject({ segmentId: 'seg:1:n1:n2', edited: true });
  });
});

describe('metricRows', () => {
  const m = (seed: number, delay: number, speed: number): RunMetrics => ({
    seed, created: 100, completed: 90, notCompleted: 10, teleports: 0, meanTravelTimeS: 300, p50TravelTimeS: 250,
    p90TravelTimeS: 600, totalDelayH: delay, totalWaitingH: 2, vehKm: 500, localVehKm: 100,
    meanSpeedKmh: speed, speedRatio: 0.6, mainRoadSpeedRatio: 0.7,
  });
  it('media das seeds e veredito pelo sentido de melhora', () => {
    const rows = metricRows([m(1, 10, 30), m(2, 12, 30)], [m(1, 8, 33), m(2, 10, 33)]);
    const delay = rows.find((r) => r.key === 'totalDelayH')!;
    expect(delay.base).toBe(11);
    expect(delay.prop).toBe(9);
    expect(delay.verdict).toBe('melhor');
    expect(rows.find((r) => r.key === 'meanSpeedKmh')!.verdict).toBe('melhor');
    expect(rows.find((r) => r.key === 'created')!.verdict).toBe('igual');
  });
});
