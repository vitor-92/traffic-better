'use client';

import type { LonLat, ValidationResult } from '@tb/core';
import { useQuery } from '@tanstack/react-query';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { JobProgress } from '@/components/JobProgress';
import { Alert, Button } from '@/components/ui';
import { api, networkUrl } from '@/lib/api';
import { demandFCs, originalsOf, selEndsFC } from '@/lib/editor/derive';
import { persistDraft, useEditor } from '@/lib/editor/store';
import { fmtDistance, fmtNum } from '@/lib/format';
import { emptyFC } from '@/lib/geo';
import { useDebounced } from '@/lib/hooks';
import { NetworkClient } from '@/lib/network/client';
import type { NetworkSummary, RenderResult, SegmentMeta } from '@/lib/network/engine';
import type { RegionDetail } from '@/lib/types';
import { DemandPanel } from './DemandPanel';
import { EditPanel } from './EditPanel';
import { Legend } from './Legend';
import { ProfilesPanel } from './ProfilesPanel';
import { RankingPanel } from './RankingPanel';
import { SimulatePanel } from './SimulatePanel';

const EditorMap = dynamic(() => import('@/components/map/EditorMap'), {
  ssr: false,
  loading: () => <div className="grid h-full place-items-center bg-slate-100 text-sm text-slate-600">Carregando mapa...</div>,
});

export function RegionClient({ id }: { id: string }) {
  const q = useQuery({
    queryKey: ['region', id],
    queryFn: () => api.getRegion(id),
    refetchInterval: (s) => (s.state.data?.region.status === 'importing' ? 3000 : false),
  });
  if (q.isLoading) return <p className="p-6 text-sm text-slate-600">Carregando regiao...</p>;
  if (q.isError)
    return (
      <div className="mx-auto max-w-lg p-6">
        <Alert kind="error" title="Nao foi possivel abrir a regiao">
          {(q.error as Error).message} <Link href="/" className="underline">Voltar ao inicio</Link>
        </Alert>
      </div>
    );
  const d = q.data!;
  if (d.region.status !== 'ready' || !d.region.networkHash)
    return (
      <div className="mx-auto max-w-lg p-6">
        <Alert kind={d.region.status === 'failed' ? 'error' : 'info'} title={d.region.name}>
          {d.region.status === 'failed'
            ? 'A importacao desta regiao falhou. Volte ao inicio e tente de novo, talvez com raio menor.'
            : 'A regiao ainda esta sendo importada. Esta pagina atualiza sozinha.'}{' '}
          <Link href="/" className="underline">Voltar ao inicio</Link>
        </Alert>
        {d.region.status === 'importing' && d.region.importJobId && (
          <div className="mt-4">
            <JobProgress jobId={d.region.importJobId} unit="blocos" onDone={() => q.refetch()} onFail={() => q.refetch()} />
          </div>
        )}
      </div>
    );
  return <RegionEditor detail={d} />;
}

type Tab = 'editar' | 'demanda' | 'perfis' | 'simular' | 'ranking';
const TABS: { id: Tab; label: string }[] = [
  { id: 'editar', label: 'Editar' },
  { id: 'demanda', label: 'Demanda' },
  { id: 'perfis', label: 'Perfis' },
  { id: 'simular', label: 'Simular' },
  { id: 'ranking', label: 'Ranking' },
];

function RegionEditor({ detail }: { detail: RegionDetail }) {
  const { region } = detail;
  const hash = region.networkHash!;
  const clientRef = useRef<NetworkClient | null>(null);
  const [summary, setSummary] = useState<NetworkSummary | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [render, setRender] = useState<RenderResult | null>(null);
  const [validation, setValidation] = useState<{ result: ValidationResult; problems: GeoJSON.FeatureCollection } | null>(null);
  const [validating, setValidating] = useState(false);
  const [tab, setTab] = useState<Tab>('editar');
  const [sheetOpen, setSheetOpen] = useState(true);
  const [focus, setFocus] = useState<{ bounds: [LonLat, LonLat]; key: number } | null>(null);

  const overrides = useEditor((s) => s.overrides);
  const selected = useEditor((s) => s.selected);
  const street = useEditor((s) => s.street);
  const tool = useEditor((s) => s.tool);
  const demand = useEditor((s) => s.demand);
  const ready = useEditor((s) => s.regionId === region.id);

  // aba inicial via ?tab= (sem useSearchParams para nao exigir Suspense)
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get('tab') as Tab | null;
    if (t && TABS.some((x) => x.id === t)) setTab(t);
  }, []);

  useEffect(() => {
    useEditor.getState().init(region.id, hash);
    return persistDraft();
  }, [region.id, hash]);

  useEffect(() => {
    const c = new NetworkClient();
    clientRef.current = c;
    c.load(networkUrl(region.id, hash)).then(setSummary, (e: Error) => setLoadError(e.message));
    return () => {
      c.dispose();
      clientRef.current = null;
    };
  }, [region.id, hash]);

  // Grafo efetivo + deslocamento de mao dupla no Web Worker; descarta respostas antigas.
  const renderSeq = useRef(0);
  useEffect(() => {
    const c = clientRef.current;
    if (!c || !summary || !ready) return;
    const seq = ++renderSeq.current;
    c.render(overrides).then((r) => seq === renderSeq.current && setRender(r), (e: Error) => setLoadError(e.message));
  }, [overrides, summary, ready]);

  // Validacao com debounce de 300 ms (tambem no worker).
  const debounced = useDebounced(overrides, 300);
  const valSeq = useRef(0);
  useEffect(() => {
    const c = clientRef.current;
    if (!c || !summary || !ready) return;
    const seq = ++valSeq.current;
    setValidating(true);
    c.validate(debounced).then(
      (v) => {
        if (seq !== valSeq.current) return;
        setValidation(v);
        setValidating(false);
      },
      () => seq === valSeq.current && setValidating(false),
    );
  }, [debounced, summary, ready]);
  const stale = validating || debounced !== overrides;

  const metaById = useMemo(() => new Map((summary?.meta ?? []).map((m) => [m.id, m])), [summary]);
  const originals = useMemo(() => originalsOf(summary?.meta ?? []), [summary]);
  const selectedIds = useMemo(() => (street ? Object.keys(street) : selected ? [selected] : []), [selected, street]);
  const selEnds = useMemo(() => selEndsFC(selected ? metaById.get(selected) : undefined), [selected, metaById]);
  const { zones, flows } = useMemo(() => demandFCs(demand), [demand]);

  // Atalhos: Ctrl+Z / Ctrl+Shift+Z (e Ctrl+Y). Ignora quando digitando em campo.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) useEditor.getState().redo();
        else useEditor.getState().undo();
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        useEditor.getState().redo();
      } else if (e.key === 'Escape') {
        const s = useEditor.getState();
        if (s.tool !== 'select') s.setTool('select');
        else s.select(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const goTo = useCallback((bounds: [LonLat, LonLat] | null) => {
    if (bounds) setFocus({ bounds, key: Date.now() });
  }, []);

  const onSegmentClick = useCallback((segId: string | null) => {
    useEditor.getState().select(segId);
    if (segId) {
      setTab('editar');
      setSheetOpen(true);
    }
  }, []);
  const onMapClick = useCallback((p: LonLat) => useEditor.getState().placePoint(p), []);

  const errors = validation?.result.warnings.filter((w) => w.severity === 'error') ?? [];

  return (
    <div className="flex h-full flex-col md:flex-row">
      <div className="relative min-h-0 flex-1">
        <EditorMap
          center={[region.centerLon, region.centerLat]}
          radiusM={region.radiusM}
          render={render}
          problems={validation?.problems ?? emptyFC()}
          selectedIds={selectedIds}
          selEnds={selEnds}
          zones={zones}
          flows={flows}
          tool={tool}
          focus={focus}
          onSegmentClick={onSegmentClick}
          onMapClick={onMapClick}
        />
        <div className="pointer-events-none absolute left-2 top-2 max-w-[calc(100%-4rem)] space-y-2">
          <div className="pointer-events-auto rounded-md bg-white/95 px-3 py-2 text-sm shadow">
            <p className="font-semibold">{region.name}</p>
            <p className="text-xs text-slate-600">
              Raio {fmtDistance(region.radiusM)}
              {region.stats && ` · ${fmtNum(region.stats.segments)} trechos · ${fmtNum(region.stats.km, 0)} km`}
            </p>
          </div>
          {!summary && !loadError && <div className="rounded-md bg-white/95 px-3 py-2 text-sm shadow">Carregando rede viaria...</div>}
          {loadError && (
            <div className="pointer-events-auto">
              <Alert kind="error" title="Falha ao carregar a rede">{loadError}</Alert>
            </div>
          )}
          {tool !== 'select' && (
            <div className="pointer-events-auto rounded-md border border-violet-300 bg-violet-50 px-3 py-2 text-sm text-violet-900 shadow" role="status">
              {tool === 'origin' ? 'Clique no mapa para marcar a ORIGEM do fluxo.' : 'Agora clique no mapa para marcar o DESTINO.'}{' '}
              <button type="button" className="ml-1 underline" onClick={() => useEditor.getState().setTool('select')}>
                Cancelar
              </button>
            </div>
          )}
          <Legend />
        </div>
      </div>

      <aside
        className={`flex shrink-0 flex-col border-t border-slate-200 bg-white md:h-full md:w-[420px] md:border-l md:border-t-0 ${sheetOpen ? 'h-[55vh]' : 'h-auto'}`}
        aria-label="Painel da proposta"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-2 md:hidden">
          <span className="px-2 text-sm font-medium">Painel</span>
          <Button variant="ghost" onClick={() => setSheetOpen((v) => !v)} aria-expanded={sheetOpen}>
            {sheetOpen ? 'Recolher ▾' : 'Expandir ▴'}
          </Button>
        </div>
        <div className={`${sheetOpen ? 'flex' : 'hidden'} min-h-0 flex-1 flex-col md:flex`}>
          <nav className="flex shrink-0 overflow-x-auto border-b border-slate-200" role="tablist" aria-label="Secoes">
            {TABS.map((t) => (
              <button
                key={t.id}
                role="tab"
                type="button"
                aria-selected={tab === t.id}
                aria-controls={`painel-${t.id}`}
                onClick={() => setTab(t.id)}
                className={`min-h-11 flex-1 whitespace-nowrap border-b-2 px-3 text-sm font-medium ${tab === t.id ? 'border-blue-700 text-blue-800' : 'border-transparent text-slate-600 hover:text-slate-900'}`}
              >
                {t.label}
                {t.id === 'simular' && errors.length > 0 && <span className="ml-1 text-red-700" aria-label="com erros">●</span>}
              </button>
            ))}
          </nav>
          <div className="min-h-0 flex-1 overflow-y-auto p-4" role="tabpanel" id={`painel-${tab}`}>
            {!summary ? (
              <p className="text-sm text-slate-600">{loadError ? 'Rede indisponivel.' : 'Carregando rede viaria...'}</p>
            ) : tab === 'editar' ? (
              <EditPanel metaById={metaById} originals={originals} validation={validation?.result ?? null} problems={validation?.problems ?? null} stale={stale} goTo={goTo} />
            ) : tab === 'demanda' ? (
              <DemandPanel goTo={goTo} />
            ) : tab === 'perfis' ? (
              <ProfilesPanel />
            ) : tab === 'simular' ? (
              <SimulatePanel regionId={region.id} validation={validation?.result ?? null} stale={stale} onShowErrors={() => setTab('editar')} />
            ) : (
              <RankingPanel detail={detail} />
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}

export type GoTo = (bounds: [LonLat, LonLat] | null) => void;
export type MetaById = Map<string, SegmentMeta>;
