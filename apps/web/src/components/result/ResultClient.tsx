'use client';

import type { EdgeOverrides, SimulationOutcome, SimulationRequest } from '@tb/core';
import { useQuery } from '@tanstack/react-query';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { JobProgress } from '@/components/JobProgress';
import type { ResultMode } from '@/components/map/ResultMap';
import { Alert, Badge, Button } from '@/components/ui';
import { api, networkUrl } from '@/lib/api';
import { fmtDateTime, fmtDuration, fmtNum, fmtSigned, isFinalStatus, STATUS_LABEL } from '@/lib/format';
import { useJob, useProfiles } from '@/lib/hooks';
import { NetworkClient } from '@/lib/network/client';
import type { StatsResult } from '@/lib/network/engine';
import { BREAKDOWN_LABEL, metricRows, type MetricRow } from '@/lib/result';
import type { Region, SimulationDetail } from '@/lib/types';

const ResultMap = dynamic(() => import('@/components/map/ResultMap'), {
  ssr: false,
  loading: () => <div className="grid h-full place-items-center bg-slate-100 text-sm text-slate-600">Carregando mapa...</div>,
});

export function ResultClient({ id }: { id: string }) {
  const q = useQuery({
    queryKey: ['simulation', id],
    queryFn: () => api.getSimulation(id),
    refetchInterval: (s) => {
      const d = s.state.data;
      if (!d) return 2000;
      if (!isFinalStatus(d.simulation.status)) return 2000;
      return false;
    },
  });

  if (q.isLoading) return <p className="p-6 text-sm text-slate-600">Carregando simulacao...</p>;
  if (q.isError)
    return (
      <div className="mx-auto max-w-lg p-6">
        <Alert kind="error" title="Nao foi possivel abrir a simulacao">
          {(q.error as Error).message} <Link href="/" className="underline">Voltar ao inicio</Link>
        </Alert>
      </div>
    );
  return <ResultView detail={q.data!} />;
}

function ResultView({ detail }: { detail: SimulationDetail }) {
  const { simulation, proposal, outcome } = detail;
  const regionQ = useQuery({ queryKey: ['region', simulation.regionId], queryFn: () => api.getRegion(simulation.regionId) });
  const jobQ = useJob(simulation.status === 'failed' ? simulation.jobId : null);
  const region = regionQ.data?.region;
  const request = simulation.request as Partial<SimulationRequest>;
  const overrides = useMemo(() => (proposal?.overrides ?? {}) as EdgeOverrides, [proposal]);

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-6xl space-y-6 p-4 md:p-6">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm text-slate-600">
              {region ? (
                <Link href={`/r/${simulation.regionId}`} className="text-blue-800 hover:underline">
                  {region.name}
                </Link>
              ) : (
                'Regiao'
              )}{' '}
              · rodada {simulation.id}
            </p>
            <h1 className="text-2xl font-semibold">{proposal?.name ?? 'Proposta'}</h1>
            <p className="text-sm text-slate-600">
              por {proposal?.author ?? '—'} · {fmtDateTime(simulation.createdAt)} ·{' '}
              {Object.keys(proposal?.overrides ?? {}).length} trecho(s) alterado(s)
            </p>
            {proposal?.description && <p className="mt-1 max-w-2xl text-sm">{proposal.description}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            <Badge tone={simulation.status === 'succeeded' ? 'green' : simulation.status === 'failed' ? 'red' : 'amber'}>
              {STATUS_LABEL[simulation.status] ?? simulation.status}
            </Badge>
            {simulation.status === 'succeeded' && <Badge tone={simulation.official ? 'blue' : 'slate'}>{simulation.official ? 'Oficial' : 'Exploratoria'}</Badge>}
          </div>
        </header>

        {!isFinalStatus(simulation.status) && (
          <section className="rounded-lg border border-slate-200 bg-white p-4">
            <h2 className="mb-2 font-semibold">Simulando</h2>
            {simulation.jobId ? <JobProgress jobId={simulation.jobId} /> : <p className="text-sm">Aguardando job...</p>}
            <p className="mt-2 text-xs text-slate-600">
              Cada seed roda o mapa original e a proposta com as mesmas viagens. Esta pagina atualiza sozinha.
            </p>
          </section>
        )}

        {simulation.status === 'failed' && (
          <Alert kind="error" title="A simulacao falhou">
            {jobQ.data?.error?.message ?? 'Erro ao rodar a simulacao.'}
            {jobQ.data?.error?.code && <span className="block text-xs">Codigo: {jobQ.data.error.code}</span>}
          </Alert>
        )}

        {simulation.status === 'succeeded' && !outcome && (
          <Alert kind="error" title="Resultado indisponivel">O arquivo do resultado nao foi encontrado no storage.</Alert>
        )}

        {outcome && (
          <Outcome outcome={outcome} region={region} overrides={overrides} request={request} />
        )}

        <footer className="flex flex-wrap gap-3 border-t border-slate-200 pt-4 text-sm">
          <Link href={`/r/${simulation.regionId}?tab=ranking`} className="text-blue-800 underline">
            Ver ranking da regiao
          </Link>
          <Link href={`/r/${simulation.regionId}`} className="text-blue-800 underline">
            Voltar ao editor
          </Link>
        </footer>
      </div>
    </div>
  );
}

function ScoreCard({ outcome }: { outcome: SimulationOutcome }) {
  const s = outcome.score;
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5" aria-labelledby="h-score">
      <h2 id="h-score" className="text-sm font-medium text-slate-600">
        Score (score v{s.scoreVersion})
      </h2>
      <p className={`mt-1 text-5xl font-bold tabular-nums ${s.score > 0 ? 'text-green-800' : s.score < 0 ? 'text-red-800' : 'text-slate-900'}`}>
        {fmtSigned(s.score)}
      </p>
      <p className="mt-1 text-sm text-slate-700">
        IC 95%: [{fmtSigned(s.ciLow)}; {fmtSigned(s.ciHigh)}]
      </p>
      <div className="mt-3">
        {s.significant ? (
          <Badge tone="green">✓ Melhoria significativa</Badge>
        ) : (
          <Badge tone="slate">≈ Dentro da margem de erro</Badge>
        )}
      </div>
      <p className="mt-3 text-xs text-slate-600">
        Ganho {fmtSigned(s.gainPct)} − penalidades {fmtNum(s.penaltyPct, 1)} pp. Ganho por seed: {s.perSeedGainPct.map((g) => fmtSigned(g)).join(' · ')}.
      </p>
    </section>
  );
}

function fmtMetric(r: MetricRow, v: number) {
  switch (r.unit) {
    case 's':
      return fmtDuration(v);
    case 'h':
      return fmtNum(v, 1);
    case 'km':
      return fmtNum(v, 0);
    case 'kmh':
      return `${fmtNum(v, 1)} km/h`;
    case 'ratio':
      return fmtNum(v, 2);
    default:
      return fmtNum(v, 0);
  }
}

function MetricsTable({ outcome }: { outcome: SimulationOutcome }) {
  const rows = metricRows(outcome.base, outcome.prop);
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4" aria-labelledby="h-metrics">
      <h2 id="h-metrics" className="mb-2 font-semibold">
        Original x proposta <span className="text-sm font-normal text-slate-600">(media de {outcome.base.length} seed(s))</span>
      </h2>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b border-slate-300 text-left text-xs text-slate-600">
            <tr>
              <th scope="col" className="py-1 pr-3">Metrica</th>
              <th scope="col" className="py-1 pr-3 text-right">Original</th>
              <th scope="col" className="py-1 pr-3 text-right">Proposta</th>
              <th scope="col" className="py-1 text-right">Variacao</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className="border-b border-slate-100">
                <th scope="row" className="py-1.5 pr-3 text-left font-normal">
                  {r.label}
                </th>
                <td className="py-1.5 pr-3 text-right tabular-nums">{fmtMetric(r, r.base)}</td>
                <td className="py-1.5 pr-3 text-right tabular-nums">{fmtMetric(r, r.prop)}</td>
                <td
                  className={`py-1.5 text-right tabular-nums ${r.verdict === 'melhor' ? 'text-green-800' : r.verdict === 'pior' ? 'text-red-800' : 'text-slate-700'}`}
                >
                  {r.change == null ? '—' : fmtSigned(r.change * 100)}{' '}
                  <span className="text-xs">{r.verdict === 'melhor' ? '▲ melhor' : r.verdict === 'pior' ? '▼ pior' : r.verdict === 'igual' ? '= igual' : ''}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Breakdown({ outcome }: { outcome: SimulationOutcome }) {
  const s = outcome.score;
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4" aria-labelledby="h-bd">
      <h2 id="h-bd" className="mb-2 font-semibold">
        Composicao do score
      </h2>
      <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
        {Object.entries(s.breakdown).map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-slate-700">{BREAKDOWN_LABEL[k] ?? k}</dt>
            <dd className="text-right tabular-nums">{fmtNum(v, Number.isInteger(v) ? 0 : 2)}</dd>
          </div>
        ))}
        <dt className="border-t border-slate-200 pt-1 font-medium">Ganho medio</dt>
        <dd className="border-t border-slate-200 pt-1 text-right font-medium tabular-nums">{fmtSigned(s.gainPct)}</dd>
        <dt className="font-medium">Penalidades</dt>
        <dd className="text-right font-medium tabular-nums">−{fmtNum(s.penaltyPct, 2)} pp</dd>
      </dl>
      <p className="mt-2 text-xs text-slate-600">
        Ganho = 40% atraso + 25% p90 + 15% tempo parado + 20% viagens concluidas. Penalidades: trechos inacessiveis, numero de mudancas e trafego desviado para ruas locais.
      </p>
      <p className="mt-1 text-xs text-slate-600">
        Validacao: {outcome.validation.changedSegments} trecho(s) alterado(s), {fmtNum(outcome.validation.inaccessibleFraction * 100, 2)}% inacessivel.
      </p>
    </section>
  );
}

function useResultStats(outcome: SimulationOutcome, region: Region | undefined, overrides: EdgeOverrides) {
  const [stats, setStats] = useState<StatsResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!region?.networkHash) return;
    // rede + grafo efetivo + estatisticas por aresta no Web Worker
    const c = new NetworkClient();
    let alive = true;
    c.load(networkUrl(region.id, region.networkHash))
      .then(() => c.stats(overrides, outcome.edgeStats))
      .then((s) => alive && setStats(s), (e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
      c.dispose();
    };
  }, [region?.id, region?.networkHash, overrides, outcome.edgeStats]);
  return { stats, error };
}

function ResultMapSection({ region, stats, error }: { region: Region | undefined; stats: StatsResult | null; error: string | null }) {
  const [mode, setMode] = useState<ResultMode>('diferenca');

  const modes: { id: ResultMode; label: string }[] = [
    { id: 'original', label: 'Original' },
    { id: 'proposta', label: 'Proposta' },
    { id: 'diferenca', label: 'Diferenca' },
  ];

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4" aria-labelledby="h-map">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 id="h-map" className="font-semibold">
          Velocidade por via
        </h2>
        <div className="flex rounded-md border border-slate-300" role="group" aria-label="Camada do mapa">
          {modes.map((m) => (
            <button
              key={m.id}
              type="button"
              aria-pressed={mode === m.id}
              onClick={() => setMode(m.id)}
              className={`min-h-11 px-3 text-sm ${mode === m.id ? 'bg-blue-700 font-medium text-white' : 'bg-white text-slate-800 hover:bg-slate-50'}`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>
      {error && <Alert kind="error">{error}</Alert>}
      <div className="h-[420px] overflow-hidden rounded-md border border-slate-200">
        {region ? (
          <ResultMap center={[region.centerLon, region.centerLat]} radiusM={region.radiusM} stats={stats} mode={mode} />
        ) : (
          <div className="grid h-full place-items-center text-sm text-slate-600">Carregando regiao...</div>
        )}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-700">
        {mode === 'diferenca' ? (
          <>
            <LegendSwatch color="#b91c1c" label="piorou ≥30% (tracejado)" />
            <LegendSwatch color="#f87171" label="piorou ~10%" />
            <LegendSwatch color="#94a3b8" label="igual" />
            <LegendSwatch color="#4ade80" label="melhorou ~10%" />
            <LegendSwatch color="#15803d" label="melhorou ≥30%" />
            <LegendSwatch color="#cbd5e1" label="sem dado" />
          </>
        ) : (
          <>
            <LegendSwatch color="#b91c1c" label="≤20% da vel. livre" />
            <LegendSwatch color="#f59e0b" label="50%" />
            <LegendSwatch color="#84cc16" label="80%" />
            <LegendSwatch color="#15803d" label="livre" />
            <LegendSwatch color="#cbd5e1" label="sem dado" />
          </>
        )}
        <span className="text-slate-600">Clique numa via para ver os valores.</span>
      </div>
    </section>
  );
}

function LegendSwatch({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1">
      <span aria-hidden="true" className="inline-block h-2 w-5 rounded" style={{ background: color }} />
      {label}
    </span>
  );
}

function RealComparison({ outcome, stats }: { outcome: SimulationOutcome; stats: StatsResult | null }) {
  const rc = outcome.realComparison;
  const nameByEdge = useMemo(() => {
    const m = new Map<string, string>();
    for (const f of stats?.base.features ?? []) {
      const p = f.properties as { id: string; name: string };
      if (p.name) m.set(p.id, p.name);
    }
    return m;
  }, [stats]);
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4" aria-labelledby="h-real">
      <h2 id="h-real" className="mb-2 font-semibold">
        Comparacao com trafego real
      </h2>
      {!rc ? (
        <p className="text-sm text-slate-600">Esta rodada nao tem dados de comparacao com trafego real.</p>
      ) : (
        <div className="space-y-3 text-sm">
          {rc.source === 'tomtom' ? (
            <Alert kind="info" title="Fonte: TomTom Traffic Flow">
              Medido em {fmtDateTime(rc.measuredAt)}.
            </Alert>
          ) : (
            <Alert kind="warning" title="Fonte: alvo padrao (sem dado real)">
              Nao ha medicao real para esta regiao. A demanda foi calibrada para uma razao velocidade/livre tipica de area urbana no pico; a comparacao abaixo e so de calibracao.
            </Alert>
          )}
          <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1">
            <dt>Razao velocidade/livre alvo{rc.source === 'tomtom' ? ' (real)' : ' (padrao)'}</dt>
            <dd className="text-right tabular-nums">{fmtNum(rc.targetSpeedRatio, 2)}</dd>
            <dt>Razao velocidade/livre simulada (original)</dt>
            <dd className="text-right tabular-nums">{fmtNum(rc.simulatedSpeedRatio, 2)}</dd>
            {rc.mapePct != null && (
              <>
                <dt>Erro medio por trecho (MAPE)</dt>
                <dd className="text-right tabular-nums">{fmtNum(rc.mapePct, 1)}%</dd>
              </>
            )}
          </dl>
          {rc.samples.length > 0 && (
            <div className="max-h-80 overflow-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 border-b border-slate-300 bg-white text-left text-xs text-slate-600">
                  <tr>
                    <th scope="col" className="py-1 pr-3">Rua</th>
                    <th scope="col" className="py-1 pr-3 text-right">Real (km/h)</th>
                    <th scope="col" className="py-1 pr-3 text-right">Livre (km/h)</th>
                    <th scope="col" className="py-1 text-right">Simulado (km/h)</th>
                  </tr>
                </thead>
                <tbody>
                  {rc.samples.map((s) => (
                    <tr key={s.edgeId} className="border-b border-slate-100">
                      <td className="py-1 pr-3">
                        {nameByEdge.get(s.edgeId) ?? 'Via sem nome'}
                        <span className="block text-xs text-slate-600">
                          {fmtNum(s.lat, 5)}, {fmtNum(s.lon, 5)}
                        </span>
                      </td>
                      <td className="py-1 pr-3 text-right tabular-nums">{fmtNum(s.realKmh, 0)}</td>
                      <td className="py-1 pr-3 text-right tabular-nums">{fmtNum(s.freeFlowKmh, 0)}</td>
                      <td className="py-1 text-right tabular-nums">{fmtNum(s.simKmh, 0)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function RunParams({ outcome, request }: { outcome: SimulationOutcome; request: Partial<SimulationRequest> }) {
  const profilesQ = useProfiles();
  const names = new Map((profilesQ.data ?? []).map((p) => [p.id, p.name]));
  const sc = outcome.scenario;
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4" aria-labelledby="h-params">
      <h2 id="h-params" className="mb-2 font-semibold">
        Parametros da rodada (auditoria)
      </h2>
      <div className="grid gap-4 md:grid-cols-2">
        <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
          <dt>Cenario</dt>
          <dd className="text-right">{sc.official ? 'Oficial' : 'Exploratorio'}</dd>
          <dt>Seeds</dt>
          <dd className="text-right font-mono text-xs">{sc.seeds.join(', ')}</dd>
          <dt>Viagens por rodada</dt>
          <dd className="text-right tabular-nums">{fmtNum(sc.trips)}</dd>
          <dt>Duracao</dt>
          <dd className="text-right">{sc.durationMinutes} min</dd>
          <dt>Aquecimento (warm-up)</dt>
          <dd className="text-right">{sc.warmupMinutes} min</dd>
          <dt>Trafego de fundo</dt>
          <dd className="text-right tabular-nums">
            {fmtNum(sc.backgroundVph)} veic/h{request.demand ? ` (x${fmtNum(request.demand.backgroundScale ?? 1, 2)})` : ''}
          </dd>
          <dt>Fluxos do usuario</dt>
          <dd className="text-right">{request.demand?.flows?.length ?? 0}</dd>
          <dt>Motor</dt>
          <dd className="text-right font-mono text-xs">{outcome.engineVersion}</dd>
          <dt>Versao do score</dt>
          <dd className="text-right">v{outcome.score.scoreVersion}</dd>
        </dl>
        <div>
          <h3 className="mb-1 text-sm font-medium">Mix de perfis</h3>
          <ul className="space-y-0.5 text-sm">
            {Object.entries(outcome.profileMix).map(([k, v]) => (
              <li key={k} className="flex justify-between">
                <span>{names.get(k) ?? k}</span>
                <span className="tabular-nums">{fmtNum(v, 1)}%</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

function Outcome({
  outcome,
  region,
  overrides,
  request,
}: {
  outcome: SimulationOutcome;
  region: Region | undefined;
  overrides: EdgeOverrides;
  request: Partial<SimulationRequest>;
}) {
  const warnings = outcome.validation.warnings;
  const [showAll, setShowAll] = useState(false);
  const { stats, error } = useResultStats(outcome, region, overrides);
  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <ScoreCard outcome={outcome} />
        <MetricsTable outcome={outcome} />
      </div>
      <ResultMapSection region={region} stats={stats} error={error} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Breakdown outcome={outcome} />
        <section className="rounded-lg border border-slate-200 bg-white p-4" aria-labelledby="h-warn">
          <h2 id="h-warn" className="mb-2 font-semibold">
            Avisos de validacao
          </h2>
          {warnings.length === 0 ? (
            <p className="text-sm text-slate-600">Nenhum aviso.</p>
          ) : (
            <ul className="space-y-2">
              {(showAll ? warnings : warnings.slice(0, 6)).map((w, i) => (
                <li key={i}>
                  <Alert kind={w.severity === 'error' ? 'error' : 'warning'}>{w.message}</Alert>
                </li>
              ))}
              {warnings.length > 6 && !showAll && (
                <Button variant="ghost" onClick={() => setShowAll(true)}>
                  Mostrar todos ({warnings.length})
                </Button>
              )}
            </ul>
          )}
        </section>
      </div>
      <RealComparison outcome={outcome} stats={stats} />
      <RunParams outcome={outcome} request={request} />
    </div>
  );
}
