'use client';

import { LIMITS } from '@tb/core';
import { Alert, Button, inputClass } from '@/components/ui';
import { boundsOf } from '@/lib/editor/derive';
import { useEditor } from '@/lib/editor/store';
import { fmtNum } from '@/lib/format';
import type { GoTo } from './RegionClient';

export function DemandPanel({ goTo }: { goTo: GoTo }) {
  const demand = useEditor((s) => s.demand);
  const tool = useEditor((s) => s.tool);
  const st = useEditor.getState;
  const zoneById = new Map(demand.zones.map((z) => [z.id, z]));
  const canCreate = demand.flows.length < LIMITS.maxFlows && demand.zones.length <= LIMITS.maxZones - 2;
  const empty = demand.backgroundScale === 0 && demand.flows.length === 0;

  return (
    <div className="space-y-5">
      <section aria-labelledby="h-bg" className="space-y-2">
        <h2 id="h-bg" className="font-semibold">
          Trafego de fundo
        </h2>
        <p className="text-sm text-slate-600">
          Viagens geradas automaticamente pela regiao. x1,00 = volume calibrado para a regiao.
        </p>
        <label htmlFor="bg" className="flex justify-between text-sm font-medium">
          <span>Escala</span>
          <span className="tabular-nums">
            x{fmtNum(demand.backgroundScale, 2)} {demand.backgroundScale === 1 && '(calibrado)'}
          </span>
        </label>
        <input
          id="bg"
          type="range"
          min={0}
          max={2}
          step={0.05}
          className="w-full"
          value={demand.backgroundScale}
          onChange={(e) => st().setBackgroundScale(Number(e.target.value))}
          aria-valuetext={`x${fmtNum(demand.backgroundScale, 2)}`}
        />
        {demand.backgroundScale !== 1 && (
          <Button variant="ghost" onClick={() => st().setBackgroundScale(1)}>
            Voltar para x1,00
          </Button>
        )}
      </section>

      <section aria-labelledby="h-flows" className="space-y-3">
        <h2 id="h-flows" className="font-semibold">
          Fluxos personalizados
        </h2>
        <p className="text-sm text-slate-600">
          Marque uma origem e um destino no mapa. Cada ponto vira uma zona circular; os veiculos saem de vias da origem e vao para vias do destino.
        </p>
        {tool === 'select' ? (
          <Button variant="primary" onClick={() => st().setTool('origin')} disabled={!canCreate}>
            + Criar fluxo
          </Button>
        ) : (
          <div className="flex items-center gap-2">
            <Alert kind="info">{tool === 'origin' ? 'Clique no mapa: origem.' : 'Clique no mapa: destino.'}</Alert>
            <Button onClick={() => st().setTool('select')}>Cancelar</Button>
          </div>
        )}
        {!canCreate && <p className="text-xs text-slate-600">Limite de fluxos/zonas atingido.</p>}

        {demand.flows.length === 0 ? (
          <p className="text-sm text-slate-600">Nenhum fluxo.</p>
        ) : (
          <ul className="space-y-3">
            {demand.flows.map((f) => {
              const from = zoneById.get(f.from);
              const to = zoneById.get(f.to);
              return (
                <li key={f.id} className="space-y-2 rounded-md border border-violet-200 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-medium">
                      {from?.name ?? '?'} → {to?.name ?? '?'}
                    </p>
                    <div className="flex gap-1">
                      <Button variant="ghost" onClick={() => from && to && goTo(boundsOf([from.center, to.center]))}>
                        Ir para
                      </Button>
                      <Button variant="danger" onClick={() => st().removeFlow(f.id)}>
                        Remover
                      </Button>
                    </div>
                  </div>
                  <label className="block text-xs font-medium text-slate-700">
                    Veiculos por hora
                    <input
                      type="number"
                      min={1}
                      max={LIMITS.maxFlowVph}
                      step={10}
                      className={inputClass}
                      value={f.vehiclesPerHour}
                      onChange={(e) => {
                        const v = Math.round(Number(e.target.value));
                        if (Number.isFinite(v)) st().updateFlow(f.id, { vehiclesPerHour: Math.min(LIMITS.maxFlowVph, Math.max(1, v)) });
                      }}
                    />
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {[from, to].map(
                      (z, i) =>
                        z && (
                          <label key={z.id} className="block text-xs font-medium text-slate-700">
                            Raio {i === 0 ? 'origem' : 'destino'} (m)
                            <input
                              type="number"
                              min={50}
                              max={3000}
                              step={50}
                              className={inputClass}
                              value={z.radiusM}
                              onChange={(e) => {
                                const v = Number(e.target.value);
                                if (Number.isFinite(v)) st().updateZone(z.id, { radiusM: Math.min(3000, Math.max(50, v)) });
                              }}
                            />
                          </label>
                        ),
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {empty && <Alert kind="error" title="Demanda vazia">Com trafego de fundo zero, crie ao menos um fluxo.</Alert>}
      {(demand.backgroundScale !== 1 || demand.flows.length > 0) && (
        <Alert kind="info">Demanda alterada: a rodada nao entra no ranking oficial.</Alert>
      )}
    </div>
  );
}
