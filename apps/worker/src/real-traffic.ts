import { midpoint, roadRank, type RealTraffic, type RealTrafficSample, type RoadNetwork } from '@tb/core';

/** Alvo padrao sem dado real: razao velocidade/livre tipica de area urbana no pico (ADR 0006). */
export const DEFAULT_TARGET_RATIO = 0.65;
const MAX_SAMPLES = 40;

/** Escolhe trechos principais espalhados (um por via nomeada) para amostrar. */
export function pickSampleSegments(net: RoadNetwork) {
  const seenNames = new Set<string>();
  return [...net.segments]
    .filter((s) => roadRank(s.highway) >= 3 && s.lengthM >= 80)
    .sort((a, b) => roadRank(b.highway) - roadRank(a.highway) || b.lengthM - a.lengthM || (a.id < b.id ? -1 : 1))
    .filter((s) => {
      const k = s.name ?? s.id;
      if (seenNames.has(k)) return false;
      seenNames.add(k);
      return true;
    })
    .slice(0, MAX_SAMPLES);
}

/**
 * TomTom Traffic Flow Segment Data (chave opcional TOMTOM_API_KEY).
 * Sem chave ou com falha: alvo padrao, explicitamente marcado como tal.
 */
export async function measureRealTraffic(net: RoadNetwork): Promise<RealTraffic> {
  const key = process.env.TOMTOM_API_KEY;
  if (!key) return { source: 'default-target', targetSpeedRatio: DEFAULT_TARGET_RATIO, samples: [] };

  const samples: RealTrafficSample[] = [];
  for (const s of pickSampleSegments(net)) {
    const [lon, lat] = midpoint(s.geometry);
    const url = `https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/12/json?point=${lat},${lon}&unit=KMPH&key=${encodeURIComponent(key)}`;
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
      if (!res.ok) continue;
      const j = (await res.json()) as { flowSegmentData?: { currentSpeed: number; freeFlowSpeed: number; confidence: number; roadClosure?: boolean } };
      const f = j.flowSegmentData;
      if (!f || f.roadClosure || !(f.freeFlowSpeed > 0)) continue;
      samples.push({
        segmentId: s.id,
        name: s.name,
        edgeId: `${s.id}:${s.access.forward ? 'f' : 'b'}`,
        lon,
        lat,
        realKmh: f.currentSpeed,
        freeFlowKmh: f.freeFlowSpeed,
        confidence: f.confidence,
      });
    } catch {
      // amostra perdida nao derruba o import
    }
  }
  if (samples.length < 5) return { source: 'default-target', targetSpeedRatio: DEFAULT_TARGET_RATIO, samples: [] };
  const w = samples.reduce((a, s) => a + s.confidence, 0) || samples.length;
  const ratio = samples.reduce((a, s) => a + (s.realKmh / s.freeFlowKmh) * (s.confidence || 1), 0) / w;
  return {
    source: 'tomtom',
    measuredAt: new Date().toISOString(),
    targetSpeedRatio: Math.round(Math.min(1, Math.max(0.2, ratio)) * 1000) / 1000,
    samples,
  };
}
