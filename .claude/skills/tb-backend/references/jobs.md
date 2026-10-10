# Jobs no banco

## Estados

```text
queued -> running -> succeeded
                  -> failed      (attempts >= maxAttempts ou erro nao recuperavel)
                  -> queued      (erro recuperavel ou lease expirado, attempts++)
queued|running -> canceled       (pedido do usuario)
```

## Campos

`id, kind ('import' | 'simulation' | 'rescore'), status, input (ou inputUrl), inputHash, progressDone, progressTotal, progressLabel, attempts, maxAttempts (3), leaseOwner, leaseUntil, error { code, message }, resultUrl, traceId, createdById, createdAt, startedAt, finishedAt`.

## Pegar job (lease)

Postgres:

```sql
UPDATE jobs SET status = 'running', lease_owner = $1, lease_until = now() + interval '2 minutes',
       attempts = attempts + 1, started_at = coalesce(started_at, now())
WHERE id = (
  SELECT id FROM jobs
  WHERE kind = ANY($2) AND (status = 'queued' OR (status = 'running' AND lease_until < now()))
  ORDER BY created_at
  FOR UPDATE SKIP LOCKED
  LIMIT 1
)
RETURNING *;
```

Mongo:

```ts
await jobs.findOneAndUpdate(
  { kind: { $in: kinds }, $or: [{ status: 'queued' }, { status: 'running', leaseUntil: { $lt: new Date() } }] },
  { $set: { status: 'running', leaseOwner: workerId, leaseUntil: addMinutes(new Date(), 2) }, $inc: { attempts: 1 } },
  { sort: { createdAt: 1 }, returnDocument: 'after' },
);
```

## Durante o processamento

- Heartbeat a cada ~30 s renova `leaseUntil` e grava progresso.
- Antes de gravar resultado, conferir que `leaseOwner` ainda e este worker (outro pode ter assumido).
- Resultado grande: subir para storage primeiro, depois marcar `succeeded` com `resultUrl` (nunca o contrario).
- Erros recuperaveis: `429`/`504` da Overpass, timeout de rede. Nao recuperaveis: validacao, grafo vazio.

## Progresso para o frontend

Polling a cada 2 s no MVP (TanStack Query com `refetchInterval` ate status final). SSE depois, se necessario.
