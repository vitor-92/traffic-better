# Fixture: Itatiba centro

`overpass.json.gz`: resposta real da Overpass (formato `out body geom`) para os blocos z13 que cobrem o raio de 1 km em torno de (-23.0058, -46.8389), capturada em 2026-10-10. Mesclada e ordenada.

Usada pelo golden test `apps/worker/test/golden.test.ts`: contagens do grafo e uma assinatura de sentidos/velocidades/faixas.

Conteudo relevante: 2.237 ways de carro, 5 rotatorias, 4 semaforos, 57 relacoes de restricao de conversao. Nao ha `oneway=-1` (coberto pelos testes sinteticos em `packages/core/test/build.test.ts`).

Se uma mudanca em `packages/core/src/osm` alterar o snapshot, revisar o diff do grafo antes de atualizar (`pnpm --filter @tb/worker test -u`).
