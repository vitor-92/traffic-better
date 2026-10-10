'use client';

import { useState } from 'react';
import { COLORS } from '@/lib/map/common';

const ITEMS: { label: string; color: string; dash?: boolean; arrow?: boolean }[] = [
  { label: 'Mao unica', color: COLORS.oneWay, arrow: true },
  { label: 'Mao dupla (uma linha por sentido)', color: COLORS.twoWay, arrow: true },
  { label: 'Editado (tracejado)', color: COLORS.edited, dash: true },
  { label: 'Selecionado', color: COLORS.selected },
  { label: 'Fechado (tracejado, sem seta)', color: COLORS.closed, dash: true },
];

export function Legend() {
  const [open, setOpen] = useState(false);
  return (
    <div className="pointer-events-auto max-w-[260px] rounded-md bg-white/95 text-xs shadow">
      <button type="button" className="min-h-9 w-full px-3 text-left font-medium" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        Legenda {open ? '▾' : '▸'}
      </button>
      {open && (
        <ul className="space-y-1.5 px-3 pb-3">
          {ITEMS.map((i) => (
            <li key={i.label} className="flex items-center gap-2">
              <svg width="34" height="10" aria-hidden="true">
                <line x1="1" y1="5" x2="33" y2="5" stroke={i.color} strokeWidth="4" strokeDasharray={i.dash ? '5 3' : undefined} />
                {i.arrow && <path d="M22 1 L30 5 L22 9 Z" fill="#0f172a" />}
              </svg>
              {i.label}
            </li>
          ))}
          <li className="flex items-center gap-2">
            <svg width="34" height="14" aria-hidden="true">
              <circle cx="17" cy="7" r="5" fill="#fff" stroke={COLORS.error} strokeWidth="3" />
            </svg>
            Cruzamento com problema
          </li>
          <li className="flex items-center gap-2">
            <svg width="34" height="10" aria-hidden="true">
              <line x1="1" y1="5" x2="33" y2="5" stroke="#7c3aed" strokeWidth="3" strokeDasharray="6 3" />
            </svg>
            Fluxo origem → destino
          </li>
          <li className="pt-1 text-slate-600">Setas aparecem a partir do zoom 15.</li>
        </ul>
      )}
    </div>
  );
}
