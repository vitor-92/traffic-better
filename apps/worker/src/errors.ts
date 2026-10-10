import type { ErrorCode } from '@tb/core';

/** Erro com codigo estavel. `retry` = falha recuperavel (rede, servico externo). */
export class JobError extends Error {
  constructor(
    public code: ErrorCode,
    message: string,
    public retry = false,
  ) {
    super(message);
  }
}

export type Progress = (done: number, total: number, label: string) => void;
