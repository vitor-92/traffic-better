'use client';

import Link from 'next/link';
import { Badge } from '@/components/ui';
import { fmtDateTime, fmtNum, fmtSigned, STATUS_LABEL } from '@/lib/format';
import type { RegionDetail } from '@/lib/types';

export function RankingPanel({ detail }: { detail: RegionDetail }) {
  const { ranking, simulations } = detail;
  return (
    <div className="space-y-6">
      <section aria-labelledby="h-rank">
        <h2 id="h-rank" className="mb-1 font-semibold">
          Ranking da regiao
        </h2>
        <p className="mb-2 text-xs text-slate-600">
          So rodadas oficiais (mix padrao, fundo x1, sem fluxos, 5 seeds), na versao atual do motor. Vale a rodada mais recente de cada proposta.
        </p>
        {ranking.length === 0 ? (
          <p className="text-sm text-slate-600">Nenhuma proposta oficial concluida ainda.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Ranking de propostas por score</caption>
              <thead className="border-b border-slate-300 text-xs text-slate-600">
                <tr>
                  <th scope="col" className="py-1 pr-2">#</th>
                  <th scope="col" className="py-1 pr-2">Proposta</th>
                  <th scope="col" className="py-1 pr-2 text-right">Score</th>
                  <th scope="col" className="py-1 pr-2">IC 95%</th>
                  <th scope="col" className="py-1">Signif.</th>
                </tr>
              </thead>
              <tbody>
                {ranking.map((r, i) => (
                  <tr key={r.simulationId} className="border-b border-slate-100 align-top">
                    <td className="py-2 pr-2 tabular-nums">{i + 1}</td>
                    <td className="py-2 pr-2">
                      <Link href={`/s/${r.simulationId}`} className="font-medium text-blue-800 hover:underline">
                        {r.name}
                      </Link>
                      <div className="text-xs text-slate-600">{r.author}</div>
                    </td>
                    <td className="py-2 pr-2 text-right font-semibold tabular-nums">{fmtSigned(r.score)}</td>
                    <td className="py-2 pr-2 text-xs tabular-nums">
                      [{fmtNum(r.ciLow, 1)}; {fmtNum(r.ciHigh, 1)}]
                    </td>
                    <td className="py-2">{r.significant ? <Badge tone="green">Sim</Badge> : <Badge>Nao</Badge>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="h-recent">
        <h2 id="h-recent" className="mb-2 font-semibold">
          Rodadas recentes
        </h2>
        {simulations.length === 0 ? (
          <p className="text-sm text-slate-600">Nenhuma rodada ainda.</p>
        ) : (
          <ul className="divide-y divide-slate-200 rounded-md border border-slate-200">
            {simulations.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-2 p-2 text-sm">
                <div className="min-w-0">
                  <Link href={`/s/${s.id}`} className="font-medium text-blue-800 hover:underline">
                    {s.proposalName}
                  </Link>
                  <p className="text-xs text-slate-600">
                    {s.author} · {fmtDateTime(s.createdAt)}
                    {s.score != null && ` · score ${fmtSigned(s.score)}`}
                    {s.status === 'succeeded' && (s.official ? ' · oficial' : ' · exploratoria')}
                  </p>
                </div>
                <Badge tone={s.status === 'succeeded' ? 'green' : s.status === 'failed' ? 'red' : 'amber'}>
                  {STATUS_LABEL[s.status] ?? s.status}
                </Badge>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
