'use client';

import { LIMITS, MAX_TILES, planImport, type LonLat } from '@tb/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { JobProgress } from '@/components/JobProgress';
import { Alert, Badge, Button, Field, inputClass } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { fmtDateTime, fmtDistance, fmtNum, importEstimate, STATUS_LABEL } from '@/lib/format';
import type { Place } from '@/lib/types';

const AreaMap = dynamic(() => import('@/components/map/AreaMap'), {
  ssr: false,
  loading: () => <div className="grid h-full place-items-center bg-slate-100 text-sm text-slate-600">Carregando mapa...</div>,
});

export function HomeClient() {
  const router = useRouter();
  const qc = useQueryClient();
  const [center, setCenter] = useState<LonLat | null>(null);
  const [radiusM, setRadiusM] = useState(1500);
  const [name, setName] = useState('');
  const [query, setQuery] = useState('');
  const [places, setPlaces] = useState<Place[] | null>(null);
  const [flyTo, setFlyTo] = useState<{ center: LonLat; key: number } | null>(null);
  const [importing, setImporting] = useState<{ regionId: string; jobId: string } | null>(null);

  const regionsQ = useQuery({
    queryKey: ['regions'],
    queryFn: api.listRegions,
    refetchInterval: (q) => (q.state.data?.some((r) => r.status === 'importing') ? 5000 : false),
  });

  const geocode = useMutation({
    mutationFn: (q: string) => api.geocode(q),
    onSuccess: (r) => setPlaces(r),
  });

  const create = useMutation({
    mutationFn: () => api.createRegion({ name: name.trim(), center: center!, radiusM }),
    onSuccess: ({ region, job }) => {
      setImporting({ regionId: region.id, jobId: job.id });
      qc.invalidateQueries({ queryKey: ['regions'] });
    },
  });

  const plan = useMemo(() => (center ? planImport(center[1], center[0], radiusM) : []), [center, radiusM]);
  const tooMany = plan.length > MAX_TILES;
  const canImport = !!center && name.trim().length > 0 && !tooMany && !create.isPending && !importing;

  const existing = useMemo(
    () => (regionsQ.data ?? []).map((r) => ({ id: r.id, name: r.name, center: [r.centerLon, r.centerLat] as LonLat, radiusM: r.radiusM })),
    [regionsQ.data],
  );

  const choosePlace = (p: Place) => {
    const c: LonLat = [p.lon, p.lat];
    setCenter(c);
    setFlyTo({ center: c, key: Date.now() });
    if (!name.trim()) setName(p.name.split(',').slice(0, 2).join(',').trim().slice(0, 120));
    setPlaces(null);
  };

  return (
    <div className="flex h-full flex-col md:flex-row">
      <div className="relative min-h-[45vh] flex-1 md:min-h-0">
        <AreaMap center={center} radiusM={radiusM} existing={existing} flyTo={flyTo} onPick={(p) => !importing && setCenter(p)} />
        {!center && (
          <div className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 rounded-full bg-white/95 px-4 py-2 text-sm text-slate-800 shadow">
            Busque um endereco ou clique no mapa para definir o centro
          </div>
        )}
      </div>

      <aside className="w-full shrink-0 overflow-y-auto border-t border-slate-200 bg-white md:w-[400px] md:border-l md:border-t-0">
        <div className="space-y-5 p-4">
          <section aria-labelledby="h-nova">
            <h1 id="h-nova" className="text-lg font-semibold">
              Importar uma area
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Escolha o centro e o raio. As vias para carros sao baixadas do OpenStreetMap pelo servidor.
            </p>
          </section>

          <form
            className="space-y-2"
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              if (query.trim().length >= 3) geocode.mutate(query.trim());
            }}
          >
            <Field label="Buscar cidade ou endereco" htmlFor="q">
              <div className="flex gap-2">
                <input
                  id="q"
                  className={inputClass}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Ex.: Itatiba, SP"
                  autoComplete="off"
                />
                <Button type="submit" variant="primary" disabled={geocode.isPending || query.trim().length < 3}>
                  {geocode.isPending ? 'Buscando...' : 'Buscar'}
                </Button>
              </div>
            </Field>
            {geocode.isError && <Alert kind="error">{(geocode.error as Error).message}</Alert>}
            {places && (
              <ul className="divide-y divide-slate-200 rounded-md border border-slate-200" aria-label="Resultados da busca">
                {places.length === 0 && <li className="p-3 text-sm text-slate-600">Nada encontrado.</li>}
                {places.map((p) => (
                  <li key={`${p.lon},${p.lat}`}>
                    <button
                      type="button"
                      className="block min-h-11 w-full px-3 py-2 text-left text-sm hover:bg-slate-50"
                      onClick={() => choosePlace(p)}
                    >
                      {p.name}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </form>

          <div className="space-y-4">
            <Field label="Nome da regiao" htmlFor="name">
              <input id="name" className={inputClass} value={name} maxLength={120} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Centro de Itatiba" />
            </Field>

            <Field label={`Raio: ${fmtDistance(radiusM)}`} htmlFor="radius" hint="De 300 m a 10 km. Areas grandes demoram mais e carregam so as vias principais longe do centro.">
              <input
                id="radius"
                type="range"
                className="w-full"
                min={LIMITS.minRadiusM}
                max={LIMITS.maxRadiusM}
                step={100}
                value={radiusM}
                onChange={(e) => setRadiusM(Number(e.target.value))}
                aria-valuetext={fmtDistance(radiusM)}
              />
            </Field>

            {center ? (
              <div className="rounded-md bg-slate-50 p-3 text-sm text-slate-800">
                <p>
                  Centro: {fmtNum(center[1], 5)}, {fmtNum(center[0], 5)}
                </p>
                <p>
                  Estimativa: <strong>{plan.length} blocos</strong>, {importEstimate(plan.length)} sem cache.
                </p>
              </div>
            ) : (
              <p className="text-sm text-slate-600">Nenhum centro definido ainda.</p>
            )}
            {tooMany && (
              <Alert kind="warning" title="Area grande demais">
                {plan.length} blocos (limite {MAX_TILES}). Reduza o raio.
              </Alert>
            )}

            <Button variant="primary" className="w-full" disabled={!canImport} onClick={() => create.mutate()}>
              {create.isPending ? 'Enviando...' : 'Importar area'}
            </Button>
            {!name.trim() && center && <p className="text-xs text-slate-600">Informe um nome para a regiao.</p>}

            {create.isError && (
              <Alert kind="error" title="Nao foi possivel iniciar a importacao">
                {(create.error as Error).message}
                {(create.error as ApiError).code === 'AREA_TOO_LARGE' && ' Reduza o raio.'}
              </Alert>
            )}

            {importing && (
              <div className="space-y-2 rounded-md border border-slate-200 p-3">
                <p className="text-sm font-medium">Importando &quot;{name}&quot;</p>
                <JobProgress
                  jobId={importing.jobId}
                  unit="blocos"
                  onDone={() => router.push(`/r/${importing.regionId}`)}
                  onFail={() => qc.invalidateQueries({ queryKey: ['regions'] })}
                  failActions={
                    <>
                      <Button onClick={() => { setImporting(null); create.reset(); }}>Tentar de novo</Button>
                      <Button onClick={() => { setImporting(null); create.reset(); setRadiusM((r) => Math.max(LIMITS.minRadiusM, Math.round(r / 2 / 100) * 100)); }}>
                        Reduzir raio
                      </Button>
                    </>
                  }
                />
              </div>
            )}
          </div>

          <section aria-labelledby="h-regioes" className="border-t border-slate-200 pt-4">
            <h2 id="h-regioes" className="mb-2 font-semibold">
              Regioes importadas
            </h2>
            {regionsQ.isLoading && <p className="text-sm text-slate-600">Carregando...</p>}
            {regionsQ.isError && <Alert kind="error">{(regionsQ.error as Error).message}</Alert>}
            {regionsQ.data?.length === 0 && <p className="text-sm text-slate-600">Nenhuma regiao ainda.</p>}
            <ul className="space-y-2">
              {regionsQ.data?.map((r) => (
                <li key={r.id} className="rounded-md border border-slate-200 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      {r.status === 'ready' ? (
                        <Link href={`/r/${r.id}`} className="font-medium text-blue-800 underline-offset-2 hover:underline">
                          {r.name}
                        </Link>
                      ) : (
                        <span className="font-medium">{r.name}</span>
                      )}
                      <p className="text-xs text-slate-600">
                        Raio {fmtDistance(r.radiusM)} · {fmtDateTime(r.createdAt)}
                        {r.stats && ` · ${fmtNum(r.stats.segments)} trechos, ${fmtNum(r.stats.km, 0)} km`}
                      </p>
                    </div>
                    <Badge tone={r.status === 'ready' ? 'green' : r.status === 'failed' ? 'red' : 'amber'}>
                      {STATUS_LABEL[r.status] ?? r.status}
                    </Badge>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </aside>
    </div>
  );
}
