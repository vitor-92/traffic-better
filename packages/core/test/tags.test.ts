import { describe, expect, it } from 'vitest';
import { carAccess, lanesOf, speedsKmh } from '../src';

describe('carAccess', () => {
  const cases: [Record<string, string>, boolean, boolean, string[]][] = [
    [{ highway: 'residential' }, true, true, []],
    [{ highway: 'residential', oneway: 'yes' }, true, false, []],
    [{ highway: 'residential', oneway: '-1' }, false, true, []],
    [{ highway: 'primary', junction: 'roundabout' }, true, false, []],
    [{ highway: 'primary', junction: 'roundabout', oneway: 'no' }, true, true, []],
    [{ highway: 'motorway' }, true, false, []],
    [{ highway: 'primary_link' }, true, true, ['link-without-oneway']],
    [{ highway: 'residential', access: 'no', motor_vehicle: 'yes' }, true, true, []],
    [{ highway: 'residential', access: 'no' }, false, false, []],
    [{ highway: 'residential', motor_vehicle: 'destination' }, true, true, ['restricted']],
    [{ highway: 'residential', oneway: 'yes', 'oneway:bicycle': 'no' }, true, false, []],
    [{ highway: 'residential', oneway: 'reversible' }, true, true, ['reversible']],
    [{ highway: 'residential', oneway: 'YES ' }, true, false, []],
    [{ highway: 'residential', 'vehicle:backward': 'no' }, true, false, []],
    [{ highway: 'residential', motorcar: 'no' }, false, false, []],
    [{ highway: 'residential', access: 'no', motorcar: 'yes' }, true, true, []],
    [{ highway: 'track', access: 'agricultural' }, false, false, []],
    [{ highway: 'residential', access: 'delivery' }, true, true, ['restricted']],
    [{ highway: 'residential', oneway: 'no', 'oneway:motorcar': 'yes' }, true, false, []],
  ];
  it.each(cases)('%j', (tags, fwd, bwd, flags) => {
    const r = carAccess(tags);
    expect([r.forward, r.backward]).toEqual([fwd, bwd]);
    expect(r.flags).toEqual(flags);
  });
});

describe('velocidade e faixas', () => {
  it('usa default CTB por classe com flag', () => {
    expect(speedsKmh({ highway: 'residential' })).toEqual({ forward: 30, backward: 30, estimated: true });
    expect(speedsKmh({ highway: 'primary', maxspeed: '50' }).forward).toBe(50);
    expect(speedsKmh({ highway: 'primary', maxspeed: '30 mph' }).forward).toBe(48);
    expect(speedsKmh({ highway: 'secondary_link' }).forward).toBe(40);
  });
  it('divide faixas em mao dupla', () => {
    expect(lanesOf({ highway: 'primary', lanes: '3' }, { forward: true, backward: true })).toMatchObject({
      forward: 2,
      backward: 1,
    });
    expect(lanesOf({ highway: 'primary', lanes: '3', oneway: 'yes' }, { forward: true, backward: false }).forward).toBe(3);
  });
});
