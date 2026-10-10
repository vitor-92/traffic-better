'use client';

import { OFFICIAL_SEEDS, type EdgeOverrides, type LonLat, type OdFlow, type OverrideState, type Zone } from '@tb/core';
import { create } from 'zustand';
import { buildCommand, execute, redo, undo, type Command, type History } from './commands';

export type Tool = 'select' | 'origin' | 'dest';

export type DemandDraft = { backgroundScale: number; zones: Zone[]; flows: OdFlow[] };

type Draft = {
  networkHash: string | null;
  overrides: EdgeOverrides;
  undoStack: Command[];
  redoStack: Command[];
  demand: DemandDraft;
  mix: Record<string, number> | null; // null = mix padrao
  proposalName: string;
  description: string;
  seeds: number;
};

type EditorState = Draft & {
  regionId: string | null;
  selected: string | null; // segmento clicado
  street: Record<string, boolean> | null; // rua inteira: segmentId -> alinhado com o selecionado
  tool: Tool;
  pendingOrigin: string | null; // zona de origem aguardando destino

  init(regionId: string, networkHash: string | null): void;
  setStates(targets: Record<string, OverrideState | undefined>, originals: Record<string, OverrideState>, label: string): void;
  undo(): void;
  redo(): void;
  select(segmentId: string | null): void;
  setStreet(street: Record<string, boolean> | null): void;
  setTool(tool: Tool): void;
  placePoint(p: LonLat): void;
  setBackgroundScale(v: number): void;
  updateZone(id: string, patch: Partial<Zone>): void;
  updateFlow(id: string, patch: Partial<OdFlow>): void;
  removeFlow(id: string): void;
  setMix(mix: Record<string, number> | null): void;
  setProposalName(v: string): void;
  setDescription(v: string): void;
  setSeeds(v: number): void;
  clearAll(): void;
};

export const DEFAULT_FLOW_VPH = 300;
export const DEFAULT_ZONE_RADIUS_M = 300;

const emptyDraft = (networkHash: string | null): Draft => ({
  networkHash,
  overrides: {},
  undoStack: [],
  redoStack: [],
  demand: { backgroundScale: 1, zones: [], flows: [] },
  mix: null,
  proposalName: '',
  description: '',
  seeds: OFFICIAL_SEEDS,
});

const toHistory = (s: Draft): History => ({ overrides: s.overrides, undo: s.undoStack, redo: s.redoStack });
const fromHistory = (h: History) => ({ overrides: h.overrides, undoStack: h.undo, redoStack: h.redo });

const draftKey = (regionId: string) => `tb:draft:${regionId}`;

function readDraft(regionId: string): Draft | null {
  try {
    const raw = sessionStorage.getItem(draftKey(regionId));
    return raw ? (JSON.parse(raw) as Draft) : null;
  } catch {
    return null;
  }
}

function nextId(prefix: string, used: string[]): string {
  let n = used.length + 1;
  while (used.includes(`${prefix}${n}`)) n++;
  return `${prefix}${n}`;
}

export const useEditor = create<EditorState>()((set, get) => ({
  ...emptyDraft(null),
  regionId: null,
  selected: null,
  street: null,
  tool: 'select',
  pendingOrigin: null,

  init(regionId, networkHash) {
    // Rascunho por regiao em sessionStorage. Overrides de rede antiga continuam e aparecem como
    // orfaos na validacao (nunca descartados em silencio).
    const draft = readDraft(regionId) ?? emptyDraft(networkHash);
    set({ ...emptyDraft(networkHash), ...draft, networkHash, regionId, selected: null, street: null, tool: 'select', pendingOrigin: null });
  },

  setStates(targets, originals, label) {
    const s = get();
    const cmd = buildCommand(s.overrides, targets, originals, label);
    set(fromHistory(execute(toHistory(s), cmd)));
  },
  undo() {
    set(fromHistory(undo(toHistory(get()))));
  },
  redo() {
    set(fromHistory(redo(toHistory(get()))));
  },
  select(segmentId) {
    set({ selected: segmentId, street: null });
  },
  setStreet(street) {
    set({ street });
  },
  setTool(tool) {
    const s = get();
    // cancelar no meio remove a origem orfa
    if (tool === 'select' && s.pendingOrigin) {
      set({
        tool,
        pendingOrigin: null,
        demand: { ...s.demand, zones: s.demand.zones.filter((z) => z.id !== s.pendingOrigin) },
      });
      return;
    }
    set({ tool, selected: tool === 'select' ? s.selected : null, street: null });
  },
  placePoint(p) {
    const s = get();
    const zones = s.demand.zones;
    if (s.tool === 'origin') {
      const id = nextId('z', zones.map((z) => z.id));
      const n = s.demand.flows.length + 1;
      set({
        demand: { ...s.demand, zones: [...zones, { id, name: `Origem ${n}`, center: p, radiusM: DEFAULT_ZONE_RADIUS_M }] },
        pendingOrigin: id,
        tool: 'dest',
      });
    } else if (s.tool === 'dest' && s.pendingOrigin) {
      const id = nextId('z', zones.map((z) => z.id));
      const fid = nextId('f', s.demand.flows.map((f) => f.id));
      const n = s.demand.flows.length + 1;
      set({
        demand: {
          ...s.demand,
          zones: [...zones, { id, name: `Destino ${n}`, center: p, radiusM: DEFAULT_ZONE_RADIUS_M }],
          flows: [...s.demand.flows, { id: fid, from: s.pendingOrigin, to: id, vehiclesPerHour: DEFAULT_FLOW_VPH }],
        },
        pendingOrigin: null,
        tool: 'select',
      });
    }
  },
  setBackgroundScale(v) {
    set((s) => ({ demand: { ...s.demand, backgroundScale: v } }));
  },
  updateZone(id, patch) {
    set((s) => ({ demand: { ...s.demand, zones: s.demand.zones.map((z) => (z.id === id ? { ...z, ...patch } : z)) } }));
  },
  updateFlow(id, patch) {
    set((s) => ({ demand: { ...s.demand, flows: s.demand.flows.map((f) => (f.id === id ? { ...f, ...patch } : f)) } }));
  },
  removeFlow(id) {
    set((s) => {
      const flows = s.demand.flows.filter((f) => f.id !== id);
      const used = new Set(flows.flatMap((f) => [f.from, f.to]));
      return { demand: { ...s.demand, flows, zones: s.demand.zones.filter((z) => used.has(z.id) || z.id === s.pendingOrigin) } };
    });
  },
  setMix(mix) {
    set({ mix });
  },
  setProposalName(v) {
    set({ proposalName: v });
  },
  setDescription(v) {
    set({ description: v });
  },
  setSeeds(v) {
    set({ seeds: v });
  },
  clearAll() {
    const s = get();
    set({ ...emptyDraft(s.networkHash), selected: null, street: null, tool: 'select', pendingOrigin: null });
  },
}));

/** Grava o rascunho da regiao atual em sessionStorage (debounce). Retorna unsubscribe. */
export function persistDraft(): () => void {
  let t: ReturnType<typeof setTimeout> | undefined;
  const unsub = useEditor.subscribe((s) => {
    if (!s.regionId) return;
    clearTimeout(t);
    const regionId = s.regionId;
    t = setTimeout(() => {
      const draft: Draft = {
        networkHash: s.networkHash,
        overrides: s.overrides,
        undoStack: s.undoStack,
        redoStack: s.redoStack,
        demand: s.demand,
        mix: s.mix,
        proposalName: s.proposalName,
        description: s.description,
        seeds: s.seeds,
      };
      try {
        sessionStorage.setItem(draftKey(regionId), JSON.stringify(draft));
      } catch {
        /* quota cheia ou modo privado: segue sem rascunho */
      }
    }, 250);
  });
  return () => {
    clearTimeout(t);
    unsub();
  };
}
