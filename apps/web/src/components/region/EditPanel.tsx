'use client';

import type { LonLat, OverrideState, ProposalWarning, ValidationResult } from '@tb/core';
import { Alert, Badge, Button } from '@/components/ui';
import { orient } from '@/lib/editor/commands';
import { boundsOf, changeStats, segmentBounds } from '@/lib/editor/derive';
import { streetSegments } from '@/lib/editor/street';
import { useEditor } from '@/lib/editor/store';
import { fmtNum, HIGHWAY_LABEL, STATE_LABEL } from '@/lib/format';
import type { SegmentMeta } from '@/lib/network/engine';
import type { GoTo, MetaById } from './RegionClient';

const ACTIONS: { state: OverrideState; label: string; title: string }[] = [
  { state: 'forward', label: 'Sentido A→B', title: 'Mao unica de A para B' },
  { state: 'backward', label: 'Sentido B→A', title: 'Mao unica de B para A' },
  { state: 'both', label: 'Mao dupla', title: 'Dois sentidos' },
  { state: 'closed', label: 'Fechar', title: 'Fechar para carros' },
];

const FLAG_LABEL: Record<string, string> = {
  restricted: 'acesso restrito (privado/destino)',
  reversible: 'sentido reversivel no OSM',
  'unknown-oneway-value': 'valor de oneway desconhecido',
  conditional: 'sentido condicional (horario)',
  'link-without-oneway': 'alca sem oneway explicito',
};

export function EditPanel({
  metaById,
  originals,
  validation,
  problems,
  stale,
  goTo,
}: {
  metaById: MetaById;
  originals: Record<string, OverrideState>;
  validation: ValidationResult | null;
  problems: GeoJSON.FeatureCollection | null;
  stale: boolean;
  goTo: GoTo;
}) {
  const overrides = useEditor((s) => s.overrides);
  const selected = useEditor((s) => s.selected);
  const street = useEditor((s) => s.street);
  const undoCount = useEditor((s) => s.undoStack.length);
  const redoCount = useEditor((s) => s.redoStack.length);
  const st = useEditor.getState;

  const meta = selected ? metaById.get(selected) : undefined;
  const current: OverrideState | undefined = meta ? (overrides[meta.id] ?? meta.original) : undefined;
  const stats = changeStats(overrides, metaById);

  const apply = (state: OverrideState | undefined) => {
    if (!meta) return;
    const targets: Record<string, OverrideState | undefined> = {};
    if (street) for (const [id, aligned] of Object.entries(street)) targets[id] = state && orient(state, aligned);
    else targets[meta.id] = state;
    const where = street ? `rua inteira (${Object.keys(street).length} trechos)` : 'trecho';
    const label = `${state ? STATE_LABEL[state] : 'Restaurar original'} · ${meta.name ?? 'via sem nome'} · ${where}`;
    st().setStates(targets, originals, label);
  };

  const selectStreet = () => {
    if (!meta) return;
    const all = [...metaById.values()];
    const m = streetSegments(all, meta.id);
    st().setStreet(Object.fromEntries(m));
    goTo(segmentBounds([...m.keys()].map((id) => metaById.get(id)!).filter(Boolean)));
  };

  const warningBounds = (w: ProposalWarning): [LonLat, LonLat] | null => {
    const pts: LonLat[] = [];
    const vids = new Set(w.vertexIds);
    for (const f of problems?.features ?? [])
      if (vids.has((f.properties as { vertexId: string }).vertexId)) pts.push((f.geometry as GeoJSON.Point).coordinates as LonLat);
    for (const sid of w.segmentIds) {
      const m = metaById.get(sid);
      if (m) pts.push([m.bbox[0], m.bbox[1]], [m.bbox[2], m.bbox[3]]);
    }
    return boundsOf(pts);
  };

  const errors = validation?.warnings.filter((w) => w.severity === 'error') ?? [];
  const warnings = validation?.warnings.filter((w) => w.severity === 'warning') ?? [];
  const changes = Object.entries(overrides).sort(([a], [b]) => (a < b ? -1 : 1));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => st().undo()} disabled={!undoCount} title="Desfazer (Ctrl+Z)" aria-keyshortcuts="Control+Z">
          ↶ Desfazer
        </Button>
        <Button onClick={() => st().redo()} disabled={!redoCount} title="Refazer (Ctrl+Shift+Z)" aria-keyshortcuts="Control+Shift+Z">
          ↷ Refazer
        </Button>
        <span className="text-xs text-slate-600">
          {stats.count} alteracao(oes) · {fmtNum(stats.km, 2)} km
        </span>
      </div>

      <section aria-labelledby="h-sel">
        <h2 id="h-sel" className="mb-2 font-semibold">
          Trecho selecionado
        </h2>
        {!meta ? (
          <p className="text-sm text-slate-600">Clique em uma via no mapa para selecionar um trecho.</p>
        ) : (
          <div className="space-y-3 rounded-md border border-orange-300 bg-orange-50/40 p-3">
            <div>
              <p className="font-medium">{meta.name ?? 'Via sem nome'}</p>
              <dl className="mt-1 grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
                <dt className="text-slate-600">Classe</dt>
                <dd>{HIGHWAY_LABEL[meta.highway] ?? meta.highway}</dd>
                <dt className="text-slate-600">Velocidade</dt>
                <dd>
                  {meta.maxspeedKmh.forward === meta.maxspeedKmh.backward
                    ? `${meta.maxspeedKmh.forward} km/h`
                    : `A→B ${meta.maxspeedKmh.forward} · B→A ${meta.maxspeedKmh.backward} km/h`}
                </dd>
                <dt className="text-slate-600">Faixas</dt>
                <dd>
                  A→B {meta.lanes.forward} · B→A {meta.lanes.backward}
                </dd>
                <dt className="text-slate-600">Comprimento</dt>
                <dd>{fmtNum(meta.lengthM)} m</dd>
                <dt className="text-slate-600">Sentido original</dt>
                <dd>{STATE_LABEL[meta.original]}</dd>
                <dt className="text-slate-600">Sentido atual</dt>
                <dd className="font-medium">
                  {STATE_LABEL[current!]} {current !== meta.original && <Badge tone="green">editado</Badge>}
                </dd>
              </dl>
              {meta.junction && <p className="mt-1 text-xs text-amber-900">⚠️ Faz parte de rotatoria.</p>}
              {meta.flags.length > 0 && (
                <p className="mt-1 text-xs text-amber-900">
                  ⚠️ Dado suspeito: {meta.flags.map((f) => FLAG_LABEL[f] ?? f).join(', ')}.
                </p>
              )}
              <p className="mt-2 text-xs text-slate-600">
                A e B estao marcados no mapa (A→B = sentido em que a via foi desenhada no OpenStreetMap).
              </p>
            </div>

            {street ? (
              <div className="flex items-center justify-between gap-2 rounded bg-white p-2 text-sm">
                <span>
                  Rua inteira: <strong>{Object.keys(street).length}</strong> trechos contiguos
                </span>
                <Button variant="ghost" onClick={() => st().setStreet(null)}>
                  So este trecho
                </Button>
              </div>
            ) : (
              <Button onClick={selectStreet} disabled={!meta.name} title={meta.name ? 'Selecionar todos os trechos contiguos com o mesmo nome' : 'Via sem nome'}>
                Rua inteira
              </Button>
            )}

            <div className="grid grid-cols-2 gap-2" role="group" aria-label="Alterar sentido">
              {ACTIONS.map((a) => (
                <Button
                  key={a.state}
                  variant={a.state === 'closed' ? 'danger' : 'secondary'}
                  title={a.title}
                  pressed={!street && current === a.state}
                  onClick={() => apply(a.state)}
                >
                  {a.label}
                </Button>
              ))}
              <Button className="col-span-2" variant="ghost" onClick={() => apply(undefined)}>
                Restaurar original
              </Button>
            </div>
          </div>
        )}
      </section>

      <section aria-labelledby="h-val" aria-live="polite">
        <h2 id="h-val" className="mb-2 flex items-center gap-2 font-semibold">
          Validacao {stale && <span className="text-xs font-normal text-slate-600">verificando...</span>}
        </h2>
        {!validation ? (
          <p className="text-sm text-slate-600">Verificando conectividade...</p>
        ) : errors.length === 0 && warnings.length === 0 ? (
          <Alert kind="success">Nenhum problema encontrado.</Alert>
        ) : (
          <ul className="space-y-2">
            {[...errors, ...warnings].map((w, i) => (
              <li key={`${w.code}-${i}`}>
                <Alert kind={w.severity === 'error' ? 'error' : 'warning'} title={w.severity === 'error' ? 'Erro (bloqueia simular)' : 'Aviso'}>
                  <p>{w.message}</p>
                  {(w.vertexIds.length > 0 || w.segmentIds.length > 0) && (
                    <button type="button" className="mt-1 min-h-8 underline" onClick={() => goTo(warningBounds(w))}>
                      Ir para no mapa
                    </button>
                  )}
                </Alert>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="h-alt">
        <h2 id="h-alt" className="mb-2 font-semibold">
          Alteracoes ({changes.length})
        </h2>
        {changes.length === 0 ? (
          <p className="text-sm text-slate-600">Nenhuma alteracao ainda.</p>
        ) : (
          <ul className="divide-y divide-slate-200 rounded-md border border-slate-200">
            {changes.map(([id, state]) => {
              const m: SegmentMeta | undefined = metaById.get(id);
              return (
                <li key={id} className="flex items-center justify-between gap-2 p-2 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{m ? (m.name ?? 'Via sem nome') : 'Trecho inexistente na rede atual'}</p>
                    <p className="text-xs text-slate-600">
                      {m ? `${STATE_LABEL[m.original]} → ${STATE_LABEL[state]}` : `orfao: ${id}`}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    {m && (
                      <Button
                        variant="ghost"
                        onClick={() => {
                          st().select(id);
                          goTo(segmentBounds([m]));
                        }}
                      >
                        Ir para
                      </Button>
                    )}
                    <Button variant="ghost" onClick={() => st().setStates({ [id]: undefined }, originals, `Desfazer · ${m?.name ?? id}`)}>
                      Desfazer
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {changes.length > 0 && (
          <Button
            variant="ghost"
            className="mt-2"
            onClick={() => st().setStates(Object.fromEntries(changes.map(([id]) => [id, undefined])), originals, 'Restaurar tudo')}
          >
            Restaurar tudo
          </Button>
        )}
      </section>
    </div>
  );
}
