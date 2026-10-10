---
name: tb-product
description: Produto e planejamento do Traffic Better. Define escopo de MVP, prioridade, criterios de aceite testaveis, quebra de tasks, registro de decisoes em ADR e consistencia de docs/planejamento.md, docs/melhorias.md e tasks/. Use quando pedirem para planejar fase ou feature, priorizar backlog, escrever criterios de aceite, decidir ou registrar decisao de arquitetura (banco, motor, worker, formato do grafo), ou atualizar documentacao depois de mudanca.
---

# TB Product

## Principios do produto

- O loop nucleo vem antes de tudo: selecionar area -> grafo -> setas -> editar sentido -> simular -> score na tela. Auth, ranking publico e layout vem depois.
- Foco geografico inicial: Itatiba. Uma cidade bem curada antes de expandir.
- Comparacao justa: proposta e original rodam com mesma rede base, demanda, perfis e seeds. Score e relativo ao original.
- Prioridades: P0 bloqueia MVP ou e limite estrutural; P1 deixa o MVP confiavel; P2 e evolucao.

## Fluxos

### Planejar feature ou fase

1. Ler a task em `tasks/` e a secao relacionada de `docs/melhorias.md`.
2. Listar decisoes pendentes que a feature precisa (D1..D5 em `tb-orchestrator`). Sem ADR: propor uma.
3. Quebrar em tasks de no maximo 1-2 dias, cada uma com skill dona.
4. Escrever criterios de aceite verificaveis (regras abaixo).
5. Atualizar o arquivo da fase em `tasks/`.

### Registrar decisao (ADR)

1. Criar `docs/adr/NNNN-titulo-curto.md` com o [template](references/adr-template.md). Numeracao sequencial, nunca reaproveitar.
2. Status `proposto` ate o usuario aprovar; depois `aceito`.
3. Decisao substituida: nova ADR com `substitui: NNNN`, e a antiga vira `substituido por`.
4. Propagar: `docs/planejamento.md` (stack), `tasks/`, agentes em `.opencode/agent/` e skills `tb-*` que citam a decisao.

### Checar consistencia de docs

- [ ] Stack em `docs/planejamento.md` bate com as ADRs aceitas.
- [ ] Toda task em `tasks/` aponta para algo que ainda faz sentido com as ADRs.
- [ ] Termos seguem o glossario de `tb-orchestrator`.
- [ ] Nenhum doc promete feature marcada como fora do MVP.

## Criterios de aceite

Bom criterio e verificavel por teste ou demo com caso concreto.

| Ruim | Bom |
|------|-----|
| "Sistema carrega vias reais" | "Import do raio de 3 km no centro de Itatiba gera grafo com 0 segmentos sem geometria e roda em < 60 s sem cache" |
| "Sentidos aparecem no mapa" | "Rotatoria de referencia da fixture aparece com setas no sentido anti-horario; via `oneway=-1` da fixture aparece contra a ordem dos nodes" |
| "Simulacao e reproduzivel" | "Mesma entrada + seed 42 gera o mesmo hash de resultado com 1 e com 8 threads" |

## Formato de task

```md
- [ ] <verbo> <objeto> (skill: tb-x, P0)
  - Aceite: <caso concreto verificavel>
```

## Nao fazer

- Nao decidir D1..D5 sozinho: propor ADR e pedir aprovacao.
- Nao inflar o MVP com itens P2.
- Nao duplicar conteudo entre docs: um lugar por assunto, os outros apontam para ele.
