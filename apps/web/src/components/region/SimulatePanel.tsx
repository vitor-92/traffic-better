'use client';

import { defaultMix, LIMITS, type ProposalWarning, type SimulationRequest, type ValidationResult } from '@tb/core';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { JobProgress } from '@/components/JobProgress';
import { Alert, Badge, Button, Field, inputClass } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { isOfficialScenario, mixSum, sameMix } from '@/lib/editor/derive';
import { useEditor } from '@/lib/editor/store';
import { useLocalStorage, useProfiles } from '@/lib/hooks';

export function SimulatePanel({
  regionId,
  validation,
  stale,
  onShowErrors,
}: {
  regionId: string;
  validation: ValidationResult | null;
  stale: boolean;
  onShowErrors: () => void;
}) {
  const router = useRouter();
  const qc = useQueryClient();
  const s = useEditor();
  const profilesQ = useProfiles();
  const [author, setAuthor] = useLocalStorage('tb:author');
  const [started, setStarted] = useState<{ simulationId: string; jobId: string } | null>(null);

  const profiles = profilesQ.data ?? [];
  const base = profiles.length ? defaultMix(profiles) : null;
  const mixIsDefault = s.mix === null || (base !== null && sameMix(s.mix, base));
  const mixOk = s.mix === null || Math.abs(mixSum(s.mix) - 100) <= 0.5;
  const official = isOfficialScenario({ mixIsDefault, demand: s.demand, seeds: s.seeds });
  const errors = validation?.warnings.filter((w) => w.severity === 'error') ?? [];
  const demandEmpty = s.demand.backgroundScale === 0 && s.demand.flows.length === 0;

  const submit = useMutation({
    mutationFn: () => {
      const req: SimulationRequest = {
        regionId,
        proposalName: s.proposalName.trim(),
        author: author.trim(),
        description: s.description.trim() || undefined,
        overrides: s.overrides,
        demand: { backgroundScale: s.demand.backgroundScale, zones: s.demand.zones, flows: s.demand.flows },
        profileMix: mixIsDefault ? undefined : (s.mix ?? undefined),
        seeds: s.seeds,
      };
      return api.createSimulation(req);
    },
    onSuccess: ({ simulation, job }) => {
      setStarted({ simulationId: simulation.id, jobId: job.id });
      qc.invalidateQueries({ queryKey: ['region', regionId] });
    },
  });

  const blockers: string[] = [];
  if (!validation || stale) blockers.push('Aguardando validacao da proposta.');
  if (errors.length) blockers.push(`${errors.length} erro(s) de conectividade na proposta.`);
  if (!s.proposalName.trim()) blockers.push('Informe o nome da proposta.');
  if (!author.trim()) blockers.push('Informe seu apelido.');
  if (!mixOk) blockers.push('O mix de perfis deve somar 100%.');
  if (demandEmpty) blockers.push('Demanda vazia (fundo x0 e nenhum fluxo).');
  const serverWarnings: ProposalWarning[] = submit.error instanceof ApiError ? submit.error.warnings : [];

  return (
    <div className="space-y-4">
      <Field label="Nome da proposta" htmlFor="pname">
        <input id="pname" className={inputClass} maxLength={80} value={s.proposalName} onChange={(e) => s.setProposalName(e.target.value)} placeholder="Ex.: Binario Rua A / Rua B" />
      </Field>
      <Field label="Descricao (opcional)" htmlFor="pdesc">
        <textarea
          id="pdesc"
          className={`${inputClass} min-h-20 py-2`}
          maxLength={500}
          value={s.description}
          onChange={(e) => s.setDescription(e.target.value)}
        />
      </Field>
      <Field label="Seu apelido" htmlFor="author" hint="Fica salvo neste navegador.">
        <input id="author" className={inputClass} maxLength={40} value={author} onChange={(e) => setAuthor(e.target.value)} />
      </Field>
      <Field label={`Seeds (repeticoes): ${s.seeds}`} htmlFor="seeds" hint="Mais seeds = intervalo de confianca menor, rodada mais lenta. Padrao: 5 (exigido no ranking).">
        <input
          id="seeds"
          type="range"
          min={1}
          max={LIMITS.maxSeeds}
          step={1}
          className="w-full"
          value={s.seeds}
          onChange={(e) => s.setSeeds(Number(e.target.value))}
        />
      </Field>

      <div className="rounded-md border border-slate-200 p-3 text-sm">
        {official ? (
          <p>
            <Badge tone="green">Oficial</Badge> Esta rodada entra no ranking da regiao.
          </p>
        ) : (
          <p>
            <Badge tone="amber">Exploratoria</Badge> Fora do ranking (mix, demanda ou seeds diferentes do cenario oficial).
          </p>
        )}
        <p className="mt-1 text-xs text-slate-600">
          {Object.keys(s.overrides).length} trecho(s) alterado(s) · {s.demand.flows.length} fluxo(s) · fundo x{s.demand.backgroundScale.toFixed(2)}
        </p>
      </div>

      {errors.length > 0 && (
        <Alert kind="error" title="A proposta isola trechos da rede">
          Corrija os erros antes de simular.{' '}
          <button type="button" className="underline" onClick={onShowErrors}>
            Ver erros
          </button>
        </Alert>
      )}

      {!started && (
        <>
          <Button variant="primary" className="w-full" disabled={blockers.length > 0 || submit.isPending} onClick={() => submit.mutate()}>
            {submit.isPending ? 'Enviando...' : 'Simular'}
          </Button>
          {blockers.length > 0 && (
            <ul className="list-disc space-y-0.5 pl-5 text-xs text-slate-700">
              {blockers.map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
          )}
        </>
      )}

      {submit.isError && (
        <Alert kind="error" title="Simulacao recusada">
          <p>{(submit.error as Error).message}</p>
          {serverWarnings.length > 0 && (
            <ul className="mt-1 list-disc pl-5">
              {serverWarnings.map((w, i) => (
                <li key={i}>{w.message}</li>
              ))}
            </ul>
          )}
        </Alert>
      )}

      {started && (
        <div className="space-y-2 rounded-md border border-slate-200 p-3">
          <p className="text-sm font-medium">Simulando...</p>
          <JobProgress jobId={started.jobId} onDone={() => router.push(`/s/${started.simulationId}`)} />
          <div className="flex flex-wrap gap-2">
            <Link href={`/s/${started.simulationId}`} className="text-sm text-blue-800 underline">
              Acompanhar na pagina do resultado
            </Link>
            <button type="button" className="text-sm underline" onClick={() => { setStarted(null); submit.reset(); }}>
              Nova rodada
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
