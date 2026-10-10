import { ERROR_CODES, type ErrorCode } from '@tb/core';

export const WEB_ERROR_CODES = ERROR_CODES;
export type WebErrorCode = ErrorCode;

export function apiError(code: WebErrorCode, status: number, extra?: { message?: string; [k: string]: unknown }) {
  const { message, ...rest } = extra ?? {};
  return Response.json(
    { error: { code, message: message ?? WEB_ERROR_CODES[code as keyof typeof WEB_ERROR_CODES], ...rest } },
    { status },
  );
}

type Issues = { issues: { path: PropertyKey[]; message: string }[] };

export function zodMessage(err: Issues): string {
  return err.issues
    .slice(0, 5)
    .map((i) => (i.path.length ? `${i.path.map(String).join('.')}: ${i.message}` : i.message))
    .join('; ');
}

const MAX_BODY_BYTES = 1_000_000;

/** Corpo declarado maior que 1 MB: rejeitar antes de ler. */
export function bodyTooLarge(req: Request): boolean {
  return Number(req.headers.get('content-length') ?? 0) > MAX_BODY_BYTES;
}

const hits = new Map<string, number[]>();

/** Rate limit em memoria por chave (IP). Suficiente para um processo web; trocar por Redis/DB com varias instancias. */
export function rateLimited(req: Request, scope: string, max: number, windowMs: number): boolean {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'local';
  const key = `${scope}:${ip}`;
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= max) {
    hits.set(key, recent);
    return true;
  }
  recent.push(now);
  hits.set(key, recent);
  return false;
}

export async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    return undefined;
  }
}

/** Remove campos internos do job (input, tentativas). */
export function jobView<T extends { input?: unknown; attempts?: number; maxAttempts?: number }>(j: T) {
  const { input: _i, attempts: _a, maxAttempts: _m, ...view } = j;
  return view;
}
