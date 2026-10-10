import type { Access } from '../types';

export type Tags = Record<string, string | undefined>;
export type CarAccess = Access & { flags: string[] };

const YES = new Set(['yes', 'true', '1']);
const REVERSE = new Set(['-1', 'reverse']);
const NO = new Set(['no', 'false', '0']);
const norm = (v?: string) => v?.trim().toLowerCase();
// valores de acesso que excluem carro de passeio / que deixam passar so com restricao
const NO_ACCESS = new Set(['no', 'agricultural', 'forestry', 'emergency', 'military', 'bus', 'psv']);
const RESTRICTED = new Set(['private', 'destination', 'delivery', 'customers', 'permit']);

/** Regras de sentido para carros. Unico lugar do sistema que interpreta oneway/acesso. */
export function carAccess(tags: Tags): CarAccess {
  const flags: string[] = [];
  const access = norm(tags.motorcar ?? tags.motor_vehicle ?? tags.vehicle ?? tags.access);
  if (access && NO_ACCESS.has(access)) return { forward: false, backward: false, flags };
  if (access && RESTRICTED.has(access)) flags.push('restricted');

  const ow = norm(tags['oneway:motorcar'] ?? tags['oneway:motor_vehicle'] ?? tags['oneway:vehicle'] ?? tags.oneway);
  let forward = true;
  let backward = true;

  if (ow && YES.has(ow)) backward = false;
  else if (ow && REVERSE.has(ow)) forward = false;
  else if (ow && NO.has(ow)) {
    /* mao dupla explicita */
  } else if (ow === 'reversible' || ow === 'alternating') flags.push('reversible');
  else if (ow) flags.push('unknown-oneway-value');
  else if (tags.junction === 'roundabout' || tags.junction === 'circular' || tags.highway === 'motorway')
    backward = false;
  else if (tags.highway?.endsWith('_link')) flags.push('link-without-oneway');

  if (tags.oneway === undefined && tags['oneway:conditional']) flags.push('conditional');

  for (const mode of ['motorcar', 'motor_vehicle', 'vehicle']) {
    if (norm(tags[`${mode}:forward`]) === 'no') forward = false;
    if (norm(tags[`${mode}:backward`]) === 'no') backward = false;
  }
  return { forward, backward, flags };
}

// CTB art. 61 (via urbana) por classe
const DEFAULT_SPEED: Record<string, number> = {
  motorway: 80,
  trunk: 80,
  primary: 60,
  secondary: 60,
  tertiary: 40,
  unclassified: 40,
  residential: 30,
  living_street: 20,
};

export function defaultSpeedKmh(highway: string): number {
  if (highway.endsWith('_link')) return Math.max(20, (DEFAULT_SPEED[highway.replace('_link', '')] ?? 40) - 20);
  return DEFAULT_SPEED[highway] ?? 30;
}

function parseSpeedValue(raw: string | undefined, highway: string): number | undefined {
  const v = norm(raw);
  if (!v) return undefined;
  if (v === 'br:urban' || v === 'br:rural') return defaultSpeedKmh(highway);
  const m = v.match(/^(\d+(?:\.\d+)?)\s*(mph|km\/h|kmh)?$/);
  if (!m) return undefined;
  const n = Number(m[1]);
  if (!(n > 0 && n < 200)) return undefined;
  return m[2] === 'mph' ? Math.round(n * 1.609) : n;
}

export function speedsKmh(tags: Tags): { forward: number; backward: number; estimated: boolean } {
  const highway = tags.highway ?? 'residential';
  const base = parseSpeedValue(tags.maxspeed, highway);
  const fwd = parseSpeedValue(tags['maxspeed:forward'], highway) ?? base;
  const bwd = parseSpeedValue(tags['maxspeed:backward'], highway) ?? base;
  const def = defaultSpeedKmh(highway);
  return { forward: fwd ?? def, backward: bwd ?? def, estimated: fwd === undefined || bwd === undefined };
}

const intOr = (v: string | undefined) => {
  const n = Number.parseInt(v ?? '', 10);
  return Number.isFinite(n) && n > 0 && n < 12 ? n : undefined;
};

export function lanesOf(
  tags: Tags,
  access: Access,
): { forward: number; backward: number; estimated: boolean } {
  const highway = tags.highway ?? 'residential';
  const big = /^(motorway|trunk|primary)/.test(highway);
  const lf = intOr(tags['lanes:forward']);
  const lb = intOr(tags['lanes:backward']);
  const total = intOr(tags.lanes);
  const oneway = access.forward !== access.backward;

  if (lf !== undefined || lb !== undefined) {
    return { forward: lf ?? 1, backward: lb ?? 1, estimated: lf === undefined || lb === undefined };
  }
  if (total !== undefined) {
    if (oneway) return { forward: total, backward: total, estimated: false };
    return { forward: Math.ceil(total / 2), backward: Math.max(1, Math.floor(total / 2)), estimated: false };
  }
  const d = big ? 2 : 1;
  return { forward: d, backward: d, estimated: true };
}

export const CAR_HIGHWAYS_FULL = [
  'motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street',
  'motorway_link', 'trunk_link', 'primary_link', 'secondary_link', 'tertiary_link',
];
export const CAR_HIGHWAYS_MAJOR = [
  'motorway', 'trunk', 'primary', 'secondary', 'tertiary',
  'motorway_link', 'trunk_link', 'primary_link', 'secondary_link', 'tertiary_link',
];
export const FILTER_VERSION = 'car-v1';

export function isCarHighway(tags: Tags): boolean {
  return !!tags.highway && CAR_HIGHWAYS_FULL.includes(tags.highway) && tags.area !== 'yes';
}

/** Classe para prioridade de juncao e cores: maior = mais importante. */
export function roadRank(highway: string): number {
  const h = highway.replace('_link', '');
  return { motorway: 7, trunk: 6, primary: 5, secondary: 4, tertiary: 3, unclassified: 2, residential: 1, living_street: 0 }[h] ?? 1;
}
