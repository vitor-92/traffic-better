---
name: tb-frontend
description: Aplicacao web Next.js do Traffic Better. Cobre paginas e rotas, layout, estado (TanStack Query e Zustand), fluxo de selecao de area com centro e raio, progresso de jobs, telas de resultado e comparacao, ranking, pagina publica de proposta, Web Workers, UX mobile e acessibilidade. Use quando o trabalho envolver Next.js, React, Tailwind, tela, pagina, componente, formulario, estado do cliente, loading/progresso, layout responsivo ou acessibilidade. Para desenho do mapa use tb-map-render; para logica de edicao use tb-proposal-editor.
---

# TB Frontend

Dono do **app e da experiencia**. Delega: desenho do mapa -> `tb-map-render`; regra de edicao -> `tb-proposal-editor`; formato de dados -> `tb-backend` (tipos gerados de `packages/contracts/`).

## Rotas

| Rota | Conteudo |
|------|----------|
| `/` | mapa + selecao de area + regioes recentes |
| `/regioes/[id]` | rede carregada, propostas da regiao, ranking resumido |
| `/regioes/[id]/editor?proposta=` | editor de proposta + painel de demanda |
| `/simulacoes/[id]` | progresso, depois resultado e comparacao |
| `/ranking/[regiaoId]` | ranking por cenario oficial |
| `/p/[propostaId]` | pagina publica compartilhavel (SSR, Open Graph com imagem antes/depois) |

## Estado

- Servidor (regioes, propostas, jobs, resultados): TanStack Query. Jobs: `refetchInterval` 2 s ate status final.
- Editor (overrides, pilha de undo, selecao): Zustand, persistido em `sessionStorage` como rascunho.
- URL guarda o que precisa ser compartilhavel (regiao, proposta, cenario, camada ativa).

```ts
const FINAL = new Set(['succeeded', 'failed', 'canceled']);

export function useJob(jobId: string) {
  return useQuery({
    queryKey: ['job', jobId],
    queryFn: () => api.getJob(jobId), // tipo gerado de packages/contracts
    refetchInterval: (q) => (q.state.data && FINAL.has(q.state.data.status) ? false : 2000),
  });
}
```

## Fluxo de selecao de area

1. Busca de endereco/bairro (geocoder com politica de uso respeitada, via backend).
2. Modo centro + raio (clique + slider ate 10 km) ou poligono.
3. Estimativa antes de confirmar: numero de tiles, tempo esperado, aviso se acima do limite.
4. Confirmar -> `POST /api/imports` -> barra "18 de 25 blocos" -> mapa preenche por tile.
5. Erro com mensagem do codigo do backend e acao ("reduzir raio", "tentar de novo").

## Regras

- Nunca chamar Overpass, geocoder publico ou simulador direto do navegador.
- Parse de grafo grande, grafo efetivo e validacao em Web Worker (Comlink ou `postMessage` tipado). Thread principal so desenha.
- Componentes de mapa com `dynamic(() => import(...), { ssr: false })`.
- Toda acao demorada tem estado de progresso e de erro; nada de spinner infinito.
- Mobile: painel inferior (bottom sheet) em vez de lateral; alvos de toque >= 44 px.
- Acessibilidade: contraste AA, estado nao so por cor, foco visivel, atalhos com alternativa por botao, textos em portugues.
- Atribuicao do OpenStreetMap visivel em toda tela com mapa.

## Telas de resultado

- Score + intervalo de confianca + metricas de apoio (definidas em `tb-scoring-ranking`).
- Comparacao original x proposta: swipe e heatmap de diferenca por aresta.
- Mostrar parametros da rodada (demanda, perfis, seeds, versoes) para auditoria.
- Replay (P2) com deck.gl `TripsLayer` sobre MapLibre.

## Testes

Componentes com Testing Library; fluxo principal com Playwright usando fixture e simulador mockado (ver `tb-qa`).
