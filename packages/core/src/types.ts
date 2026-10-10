// Termos seguem o glossario do tb-orchestrator.

export type LonLat = [number, number];

export type Access = { forward: boolean; backward: boolean };

export type VertexControl = 'traffic_signals' | 'stop' | 'give_way' | 'none';

export type Vertex = { id: string; lon: number; lat: number; control: VertexControl };

export type Segment = {
  id: string; // seg:{wayId}:{fromNode}:{toNode}
  wayId: number;
  from: string;
  to: string;
  geometry: LonLat[]; // ordem da way
  lengthM: number;
  highway: string;
  name?: string;
  junction?: string;
  maxspeedKmh: { forward: number; backward: number };
  lanes: { forward: number; backward: number };
  access: Access;
  flags: string[];
};

export type Restriction = {
  id: string;
  kind: string; // no_left_turn, only_straight_on, ...
  fromSegment: string;
  via: string;
  toSegment: string;
};

export type RoadNetwork = {
  version: 1;
  osmSnapshot: string;
  filterVersion: string;
  bbox: [number, number, number, number]; // west, south, east, north
  center: LonLat;
  radiusM: number;
  vertices: Vertex[];
  segments: Segment[];
  restrictions: Restriction[];
};

export type EdgeDir = 'f' | 'b';

export type Edge = {
  id: string; // {segmentId}:f | {segmentId}:b
  segmentId: string;
  dir: EdgeDir;
  from: string;
  to: string;
  geometry: LonLat[]; // sentido de trafego
  lengthM: number;
  speedKmh: number;
  lanes: number;
  highway: string;
  name?: string;
};

export type OverrideState = 'forward' | 'backward' | 'both' | 'closed';
export type EdgeOverrides = Record<string, OverrideState>;

export type Severity = 'error' | 'warning';
export type ProposalWarning = {
  code: string;
  severity: Severity;
  segmentIds: string[];
  vertexIds: string[];
  message: string;
};

// Demanda (tb-demand)
export type Zone = { id: string; name: string; center: LonLat; radiusM: number };
export type OdFlow = {
  id: string;
  from: string; // zone id
  to: string; // zone id
  vehiclesPerHour: number;
};
export type DemandSpec = {
  // demanda de fundo gerada automaticamente (gravitacional) + fluxos do usuario
  backgroundScale: number; // 1 = volume calibrado da regiao
  zones: Zone[];
  flows: OdFlow[];
  durationMinutes: number;
  warmupMinutes: number;
};

export type ProfileMix = Record<string, number>; // profileId -> percentual (soma 100)
