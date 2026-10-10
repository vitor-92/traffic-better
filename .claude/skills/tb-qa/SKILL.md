---
name: tb-qa
description: Qualidade e revisao do Traffic Better. Cobre estrategia de testes por area, fixture congelada de Itatiba, testes de tabela de tags OSM, golden test do grafo, determinismo e conservacao do simulador, testes de contrato, E2E com Playwright, benchmarks e checklist de revisao com os bugs conhecidos do dominio. Use quando pedirem para testar, revisar codigo ou PR, criar fixture, investigar regressao, conferir se uma entrega esta pronta, ou como etapa final de qualquer mudanca em dado viario, simulacao ou score.
---

# TB QA

## Fixture de referencia

`fixtures/itatiba-centro/`: resposta Overpass congelada (raio ~1 km), grafo esperado, demanda pequena, perfis. Base de golden tests, E2E e benchmark. Atualizar so de proposito, com diff revisado.

Pontos conhecidos na fixture (documentar em `fixtures/itatiba-centro/README.md`): uma rotatoria, uma via `oneway=-1`, um semaforo, uma restricao de conversao, uma way que cruza 2+ cruzamentos.

## Testes por area

| Area | Testes minimos |
|------|---------------|
| `tb-osm-import` | tabela de `carAccess` (tagging.md); way com cruzamento no meio vira 2 segmentos; `oneway=-1` gera aresta `:b` com geometria invertida; rotatoria vira ciclo dirigido; merge de 2 tiles com way na borda nao duplica; golden test da fixture (contagens + sentidos dos pontos conhecidos) |
| `tb-map-render` | snapshot visual (Playwright) das setas nos pontos conhecidos; seta da via `oneway=-1` contra a ordem dos nodes |
| `tb-proposal-editor` | override igual ao original e removido; undo/redo; fechar ponte unica gera `isolated-vertices`; override orfao detectado |
| `tb-demand` | zona sem aresta gera erro; sorteio com mesma seed e igual |
| `tb-simulation` | determinismo 1 x N threads; conservacao com proptest; rede de 2 rotas com desvio; perfil agressivo muda metricas na direcao esperada; benchmark 1/3/10 km |
| `tb-scoring-ranking` | proposta igual ao original da score ~0 com IC cobrindo 0; `base = 0` nao divide por zero; nova `scoreVersion` gera ranking separado |
| `tb-backend` | contratos validados nos dois lados; transicoes de job; lease expirado volta para fila; limites retornam codigo certo |
| `tb-frontend` | E2E: selecionar area da fixture, inverter via, rodar simulacao mockada, ver resultado |

## Checklist de revisao

Bugs conhecidos do dominio. Revisar todo diff que toca a area:

- [ ] Coordenadas `[lon, lat]` em todo GeoJSON/MapLibre.
- [ ] `oneway=-1`, rotatoria e `motorway` implicitos tratados; regra de sentido so em `tb-osm-import`.
- [ ] Seta como icone apontando +X, `icon-keep-upright: false`.
- [ ] Grafo montado apos merge dos tiles, nao por tile.
- [ ] Edicao por segmento, ids estaveis, override no-op removido.
- [ ] Nada grande inline no banco (16 MB Mongo / Vercel ~4,5 MB por resposta).
- [ ] Overpass so no worker, com User-Agent, retry e cache.
- [ ] Simulacao: sem `HashMap` iterado no loop, RNG por agente derivado da seed, soma em ordem fixa.
- [ ] Original e proposta com mesma rede base, demanda e seeds.
- [ ] Score calculado no servidor com `scoreVersion` e `engineVersion` gravados.
- [ ] Entrada validada (Zod no web, revalidada no worker), limites aplicados.
- [ ] Atribuicao do OSM visivel.
- [ ] Sem secret em codigo ou log.

## Relatorio

```md
## Revisao: <escopo>
P0 (bloqueia): `arquivo:linha` - problema. Correcao.
P1: ...
P2: ...
Testes rodados: <comando> -> <resultado>
Faltando teste para: ...
```

Entrega so esta pronta com P0 zerado e os testes minimos da area existindo e passando. Relatar falhas com a saida real, sem suavizar.
