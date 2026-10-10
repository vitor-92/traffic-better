---
name: tb-proposal-editor
description: Editor de propostas do Traffic Better. Cobre overrides de sentido por segmento, aplicacao no grafo efetivo, undo/redo, validacao de conectividade, avisos de sanidade, comparacao com o original e salvamento so das diferencas. Use quando o trabalho envolver inverter, abrir ou fechar via, edgeOverrides, MapProposal, desfazer/refazer, validar se a proposta ilhou ruas ou bairros, ou comparar proposta com mapa original.
---

# TB Proposal Editor

Dono da **logica de edicao**. Desenho e de `tb-map-render`; persistencia e de `tb-backend`.

## Modelo

```ts
type OverrideState = 'forward' | 'backward' | 'both' | 'closed'; // relativo a ordem da way
type EdgeOverrides = Record<string /* segmentId */, OverrideState>;

type MapProposal = {
  baseNetworkHash: string;   // identidade da rede base
  overrides: EdgeOverrides;  // so diferencas
  name: string;
  description?: string;
  parentProposalId?: string; // fork
};
```

- Override igual ao original e **removido** (nao guardar no-op).
- `restaurar original` = remover a chave.
- Override de segmento que nao existe mais na rede (reimport) = **orfao**: mostrar ao usuario, nunca descartar em silencio.

## Grafo efetivo

Funcao pura, mesma no navegador e no worker:

```ts
const toAccess = (s: OverrideState) => ({
  forward: s === 'forward' || s === 'both',
  backward: s === 'backward' || s === 'both',
});

export function effectiveEdges(network: RoadNetwork, overrides: EdgeOverrides) {
  return network.segments.flatMap((seg) =>
    edgesOf(seg, overrides[seg.id] ? toAccess(overrides[seg.id]) : seg.access),
  );
}
```

`edgesOf` vem de `tb-osm-import` (graph.md). Nunca reimplementar.

## Undo/redo

Pilha de comandos `{ segmentId, before, after }`. `Ctrl+Z` / `Ctrl+Shift+Z`. Edicao em lote (ex.: "inverter rua inteira") = um comando com varios segmentos. Limpar redo ao editar.

## Edicao assistida

- Clique seleciona um **segmento**. Acao "selecionar rua inteira" estende para segmentos consecutivos com mesmo `name` + `wayId` contiguos.
- Inverter rua inteira mantem coerencia: todos os segmentos no mesmo sentido.
- Preview das setas antes de confirmar.

## Validacao

Rodar em Web Worker a cada mudanca (debounce ~200 ms). Detalhes e codigos de aviso: [validation.md](references/validation.md).

- **Erro** (bloqueia rodar simulacao oficial): proposta cria vertices sem saida ou sem entrada em relacao ao maior componente fortemente conexo da rede original.
- **Aviso** (nao bloqueia): beco sem saida novo, mao unica que desemboca contra mao unica, rotatoria invertida, `motorway` alterada, muitas mudancas.

## Comparacao

- Lista lateral das mudancas com "ir para" e "desfazer esta".
- Swipe original x proposta.
- Contadores: segmentos alterados, km alterados, vertices afetados.

## Nao fazer

- Nao copiar o grafo inteiro na proposta.
- Nao validar so no cliente: `tb-backend` revalida no servidor antes de aceitar a rodada oficial.
