'use client';

import type { EdgeOverrides, EdgeStat } from '@tb/core';
import {
  createEngine,
  type EngineRequest,
  type NetworkSummary,
  type RenderResult,
  type StatsResult,
  type ValidateResult,
} from './engine';

type Pending = { req: EngineRequest; resolve: (v: unknown) => void; reject: (e: Error) => void };

/**
 * Cliente da rede. Usa Web Worker; se o navegador/bundler nao permitir, cai para
 * o mesmo engine no main thread (mais lento em redes grandes, mesmo resultado).
 */
export class NetworkClient {
  private worker: Worker | null = null;
  private local: ReturnType<typeof createEngine> | null = null;
  private seq = 0;
  private pending = new Map<number, Pending>();
  private lastLoad: EngineRequest | null = null;

  constructor() {
    try {
      this.worker = new Worker(new URL('./network.worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e: MessageEvent<{ id: number; ok: boolean; data?: unknown; error?: string }>) => {
        const p = this.pending.get(e.data.id);
        if (!p) return;
        this.pending.delete(e.data.id);
        if (e.data.ok) p.resolve(e.data.data);
        else p.reject(new Error(e.data.error));
      };
      this.worker.onerror = (e) => {
        // worker quebrou (ex.: erro de carga do modulo): passa a rodar no main thread e
        // reexecuta os pedidos pendentes na mesma ordem (o primeiro e sempre o 'load').
        console.warn('Web Worker da rede falhou; processando no main thread.', e.message);
        const replay = [...this.pending.values()];
        this.pending.clear();
        this.worker?.terminate();
        this.worker = null;
        const local = (this.local = createEngine());
        // rede ja carregada no worker morto: recarrega antes do resto
        const reload = this.lastLoad && replay[0]?.req.type !== 'load' ? local(this.lastLoad).catch(() => undefined) : Promise.resolve();
        replay.reduce<Promise<unknown>>(
          (chain, p) => chain.then(() => local(p.req).then(p.resolve, p.reject)),
          reload,
        );
      };
    } catch {
      this.local = createEngine();
    }
  }

  private call<T>(req: EngineRequest): Promise<T> {
    if (!this.worker) {
      this.local ??= createEngine();
      return this.local(req) as Promise<T>;
    }
    const id = ++this.seq;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { req, resolve: resolve as (v: unknown) => void, reject });
      this.worker!.postMessage({ id, req });
    });
  }

  load(path: string) {
    const req: EngineRequest = { type: 'load', url: new URL(path, window.location.origin).href };
    this.lastLoad = req;
    return this.call<NetworkSummary>(req);
  }
  render(overrides: EdgeOverrides) {
    return this.call<RenderResult>({ type: 'render', overrides });
  }
  validate(overrides: EdgeOverrides) {
    return this.call<ValidateResult>({ type: 'validate', overrides });
  }
  stats(overrides: EdgeOverrides, stats: { base: Record<string, EdgeStat>; prop: Record<string, EdgeStat> }) {
    return this.call<StatsResult>({ type: 'stats', overrides, stats });
  }
  dispose() {
    this.worker?.terminate();
    this.worker = null;
    this.pending.clear();
  }
}
