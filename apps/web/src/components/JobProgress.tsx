'use client';

import { useEffect, useRef } from 'react';
import { progressPct, progressText, STATUS_LABEL } from '@/lib/format';
import { useJob } from '@/lib/hooks';
import type { Job } from '@/lib/types';
import { Alert, ProgressBar } from './ui';

/** Barra de progresso de um job com polling de 2 s. Chama onDone/onFail uma vez. */
export function JobProgress({
  jobId,
  unit,
  onDone,
  onFail,
  failActions,
}: {
  jobId: string;
  unit?: string;
  onDone?: (job: Job) => void;
  onFail?: (job: Job) => void;
  failActions?: React.ReactNode;
}) {
  const q = useJob(jobId);
  const fired = useRef(false);
  const job = q.data;

  useEffect(() => {
    if (!job || fired.current) return;
    if (job.status === 'succeeded') {
      fired.current = true;
      onDone?.(job);
    } else if (job.status === 'failed' || job.status === 'canceled') {
      fired.current = true;
      onFail?.(job);
    }
  }, [job, onDone, onFail]);

  if (q.isError)
    return <Alert kind="error" title="Nao foi possivel consultar o progresso">{(q.error as Error).message}</Alert>;
  if (!job) return <ProgressBar pct={0} label="Consultando..." />;

  if (job.status === 'failed' || job.status === 'canceled')
    return (
      <Alert kind="error" title={job.status === 'failed' ? 'Falhou' : 'Cancelado'}>
        <p>{job.error?.message ?? 'Erro desconhecido.'}</p>
        {job.error?.code && <p className="mt-1 text-xs opacity-80">Codigo: {job.error.code}</p>}
        {failActions && <div className="mt-2 flex flex-wrap gap-2">{failActions}</div>}
      </Alert>
    );

  const pct = job.status === 'succeeded' ? 100 : progressPct(job.progressDone, job.progressTotal);
  const base =
    job.status === 'queued'
      ? 'Na fila, aguardando o worker...'
      : job.progressLabel ||
        (job.progressTotal ? `${job.progressDone} de ${job.progressTotal}${unit ? ` ${unit}` : ''}` : STATUS_LABEL[job.status]);
  return (
    <div aria-live="polite">
      <ProgressBar pct={pct} label={progressText(job.progressDone, job.progressTotal, base)} />
    </div>
  );
}
