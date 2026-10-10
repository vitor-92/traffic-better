import { describe, expect, it } from 'vitest';
import { buildCommand, execute, orient, redo, undo, type History } from './commands';
import { streetSegments } from './street';

const originals = { 'seg:1:a:b': 'both', 'seg:2:b:c': 'forward' } as const;

describe('commands', () => {
  it('override igual ao original e removido (sem no-op)', () => {
    const cmd = buildCommand({ 'seg:2:b:c': 'backward' }, { 'seg:2:b:c': 'forward' }, originals, 'x');
    expect(cmd?.changes).toEqual([{ segmentId: 'seg:2:b:c', before: 'backward', after: undefined }]);
  });

  it('comando vazio quando nada muda', () => {
    expect(buildCommand({}, { 'seg:1:a:b': 'both' }, originals, 'x')).toBeNull();
    expect(buildCommand({}, { 'seg:1:a:b': undefined }, originals, 'x')).toBeNull();
  });

  it('undo/redo e limpar redo ao editar', () => {
    let h: History = { overrides: {}, undo: [], redo: [] };
    h = execute(h, buildCommand(h.overrides, { 'seg:1:a:b': 'forward' }, originals, 'a'));
    h = execute(h, buildCommand(h.overrides, { 'seg:1:a:b': 'closed', 'seg:2:b:c': 'both' }, originals, 'b'));
    expect(h.overrides).toEqual({ 'seg:1:a:b': 'closed', 'seg:2:b:c': 'both' });
    h = undo(h);
    expect(h.overrides).toEqual({ 'seg:1:a:b': 'forward' });
    h = undo(h);
    expect(h.overrides).toEqual({});
    h = redo(h);
    expect(h.overrides).toEqual({ 'seg:1:a:b': 'forward' });
    expect(h.redo).toHaveLength(1);
    h = execute(h, buildCommand(h.overrides, { 'seg:2:b:c': 'backward' }, originals, 'c'));
    expect(h.redo).toHaveLength(0);
    expect(undo(undo(h)).overrides).toEqual({});
  });

  it('orient troca sentido de trecho desenhado ao contrario', () => {
    expect(orient('forward', false)).toBe('backward');
    expect(orient('backward', false)).toBe('forward');
    expect(orient('both', false)).toBe('both');
    expect(orient('forward', true)).toBe('forward');
  });
});

describe('streetSegments', () => {
  // a -> b -> c -> d na Rua X, mas o trecho c-d foi desenhado ao contrario (d -> c)
  const segs = [
    { id: 's1', from: 'a', to: 'b', name: 'Rua X' },
    { id: 's2', from: 'b', to: 'c', name: 'Rua X' },
    { id: 's3', from: 'd', to: 'c', name: 'Rua X' },
    { id: 's4', from: 'c', to: 'e', name: 'Rua Y' },
    { id: 's5', from: 'x', to: 'y', name: 'Rua X' }, // mesmo nome, nao contiguo
    { id: 's6', from: 'b', to: 'z' }, // sem nome
  ];

  it('pega trechos contiguos com mesmo nome e orientacao relativa', () => {
    const m = streetSegments(segs, 's2');
    expect([...m.keys()].sort()).toEqual(['s1', 's2', 's3']);
    expect(m.get('s1')).toBe(true);
    expect(m.get('s2')).toBe(true);
    expect(m.get('s3')).toBe(false);
  });

  it('via sem nome seleciona so o proprio trecho', () => {
    expect([...streetSegments(segs, 's6').keys()]).toEqual(['s6']);
  });

  it('respeita limite', () => {
    expect(streetSegments(segs, 's1', 2).size).toBe(2);
  });
});
