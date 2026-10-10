import type { Access, Edge, EdgeOverrides, OverrideState, RoadNetwork, Segment } from '../types';

export function toAccess(s: OverrideState): Access {
  return { forward: s === 'forward' || s === 'both', backward: s === 'backward' || s === 'both' };
}

export function accessToState(a: Access): OverrideState {
  if (a.forward && a.backward) return 'both';
  if (a.forward) return 'forward';
  if (a.backward) return 'backward';
  return 'closed';
}

/** Arestas dirigidas de um segmento. Geometria sempre no sentido de trafego. */
export function edgesOf(seg: Segment, access: Access = seg.access): Edge[] {
  const out: Edge[] = [];
  // mao unica criada pelo usuario em via de mao dupla soma as faixas
  const oneway = access.forward !== access.backward;
  const wasTwoWay = seg.access.forward && seg.access.backward;
  const lanes = (d: 'forward' | 'backward') =>
    oneway && wasTwoWay ? seg.lanes.forward + seg.lanes.backward : seg.lanes[d];
  const speed = (d: 'forward' | 'backward') => seg.maxspeedKmh[d];
  if (access.forward)
    out.push({
      id: `${seg.id}:f`, segmentId: seg.id, dir: 'f', from: seg.from, to: seg.to, geometry: seg.geometry,
      lengthM: seg.lengthM, speedKmh: speed('forward'), lanes: lanes('forward'), highway: seg.highway, name: seg.name,
    });
  if (access.backward)
    out.push({
      id: `${seg.id}:b`, segmentId: seg.id, dir: 'b', from: seg.to, to: seg.from, geometry: [...seg.geometry].reverse(),
      lengthM: seg.lengthM, speedKmh: speed('backward'), lanes: lanes('backward'), highway: seg.highway, name: seg.name,
    });
  return out;
}

export function effectiveAccess(seg: Segment, overrides: EdgeOverrides): Access {
  const o = overrides[seg.id];
  return o ? toAccess(o) : seg.access;
}

export function effectiveEdges(net: RoadNetwork, overrides: EdgeOverrides): Edge[] {
  return net.segments.flatMap((seg) => edgesOf(seg, effectiveAccess(seg, overrides)));
}

/** Remove overrides no-op e orfaos. Retorna overrides limpos + ids orfaos. */
export function normalizeOverrides(net: RoadNetwork, overrides: EdgeOverrides) {
  const byId = new Map(net.segments.map((s) => [s.id, s]));
  const clean: EdgeOverrides = {};
  const orphans: string[] = [];
  for (const [id, st] of Object.entries(overrides).sort(([a], [b]) => (a < b ? -1 : 1))) {
    const seg = byId.get(id);
    if (!seg) {
      orphans.push(id);
      continue;
    }
    if (st !== accessToState(seg.access)) clean[id] = st;
  }
  return { overrides: clean, orphans };
}
