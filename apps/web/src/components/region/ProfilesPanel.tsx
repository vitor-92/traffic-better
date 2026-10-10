'use client';

import { defaultMix } from '@tb/core';
import { Alert, Button } from '@/components/ui';
import { mixSum } from '@/lib/editor/derive';
import { useEditor } from '@/lib/editor/store';
import { fmtNum } from '@/lib/format';
import { useProfiles } from '@/lib/hooks';

export function ProfilesPanel() {
  const q = useProfiles();
  const mixState = useEditor((s) => s.mix);
  const st = useEditor.getState;

  if (q.isLoading) return <p className="text-sm text-slate-600">Carregando perfis...</p>;
  if (q.isError)
    return (
      <Alert kind="error" title="Perfis indisponiveis">
        {(q.error as Error).message} A simulacao usa o mix padrao do servidor.
      </Alert>
    );
  const profiles = q.data ?? [];
  if (!profiles.length) return <Alert kind="warning">Nenhum perfil de motorista cadastrado no servidor.</Alert>;

  const base = defaultMix(profiles);
  const mix = mixState ?? base;
  const sum = mixSum(mix);
  const ok = Math.abs(sum - 100) <= 0.5;

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600">
        Percentual de cada estilo de motorista na simulacao. O mix padrao e baseado em dados de infracoes e na literatura de calibracao (ADR 0007).
      </p>
      <Alert kind="info">
        So o <strong>mix padrao + trafego de fundo x1 + sem fluxos + 5 seeds</strong> entra no ranking oficial.
      </Alert>

      <ul className="space-y-4">
        {profiles.map((p) => {
          const v = mix[p.id] ?? 0;
          return (
            <li key={p.id} className="space-y-1">
              <label htmlFor={`mix-${p.id}`} className="flex justify-between text-sm font-medium">
                <span>{p.name}</span>
                <span className="tabular-nums">
                  {fmtNum(v)}% {v !== p.defaultShare && <span className="text-xs font-normal text-slate-600">(padrao {p.defaultShare}%)</span>}
                </span>
              </label>
              <input
                id={`mix-${p.id}`}
                type="range"
                min={0}
                max={100}
                step={1}
                className="w-full"
                value={v}
                onChange={(e) => st().setMix({ ...mix, [p.id]: Number(e.target.value) })}
                aria-valuetext={`${v}%`}
              />
              <p className="text-xs text-slate-600">{p.summary}</p>
            </li>
          );
        })}
      </ul>

      <div className={`rounded-md border p-3 text-sm ${ok ? 'border-green-300 bg-green-50 text-green-900' : 'border-red-300 bg-red-50 text-red-900'}`} role="status">
        Soma: <strong className="tabular-nums">{fmtNum(sum, 1)}%</strong> {ok ? '✓ ok' : '✗ deve somar 100%'}
      </div>
      <Button onClick={() => st().setMix(null)} disabled={mixState === null}>
        Restaurar mix padrao (baseado em dados)
      </Button>
    </div>
  );
}
