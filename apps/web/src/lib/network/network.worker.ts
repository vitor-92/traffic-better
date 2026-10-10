/// <reference lib="es2023" />
import { createEngine, type EngineRequest } from './engine';

// Web Worker: parse da rede, grafo efetivo, deslocamento de mao dupla e validacao
// ficam fora da thread principal (tb-frontend). A rede fica so aqui; o main thread
// recebe metadados leves e GeoJSON pronto para desenhar.

type Ctx = {
  postMessage(msg: unknown): void;
  onmessage: ((e: MessageEvent<{ id: number; req: EngineRequest }>) => void) | null;
};
const ctx = self as unknown as Ctx;
const handle = createEngine();

// fila sequencial: respostas na mesma ordem dos pedidos
let chain: Promise<void> = Promise.resolve();
ctx.onmessage = (e) => {
  const { id, req } = e.data;
  chain = chain.then(async () => {
    try {
      ctx.postMessage({ id, ok: true, data: await handle(req) });
    } catch (err) {
      ctx.postMessage({ id, ok: false, error: (err as Error).message ?? String(err) });
    }
  });
};
