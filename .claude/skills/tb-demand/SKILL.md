---
name: tb-demand
description: Demanda de trafego do Traffic Better. Cobre zonas de origem e destino, pares OD com volume por periodo, presets (pico manha, pico tarde, escola, evento), geracao automatica por uso do solo, conversao de zonas em pontos do grafo e versionamento do DemandScenario. Use quando o trabalho envolver de onde para onde os carros vao, fluxo de transito definido pelo usuario, matriz origem-destino, volume de veiculos, periodo de simulacao ou geracao de viagens.
---

# TB Demand

Dono de **quem viaja, de onde, para onde e quando**. Sem demanda definida, a simulacao usa OD aleatorio e o resultado nao representa cenario real.

## Modelo

```ts
type Zone = { id: string; name: string; polygon: GeoJSON.Polygon; kind?: 'residential' | 'commercial' | 'school' | 'industrial' | 'event' };

type OdFlow = {
  from: string;            // zone id
  to: string;              // zone id
  vehiclesPerHour: number;
  start: string;           // "07:00"
  end: string;             // "08:30"
  profile?: number[];      // fracao por intervalo de 15 min (soma 1); default uniforme
};

type DemandScenario = {
  id: string;
  regionId: string;
  baseNetworkHash: string;
  version: number;         // imutavel; editar = nova versao
  name: string;            // "Pico manha - bairros para centro"
  zones: Zone[];
  flows: OdFlow[];
  source: 'user' | 'preset' | 'generated' | 'official';
};
```

## Regras

- **Mesma demanda para original e proposta.** A rodada guarda `demandScenarioId + version`.
- Demanda e imutavel por versao. Ranking referencia versao exata.
- Validar: zonas dentro da regiao, `from != to` (ou permitir intrazonal com flag), volumes > 0 e abaixo do limite, horarios dentro do periodo.
- Limite de volume total proporcional ao tamanho da rede (combinar com `tb-simulation`).

## Zona -> pontos do grafo

Cada viagem precisa de aresta de origem e de destino:

1. Arestas cujo ponto medio esta dentro do poligono, preferindo `residential`, `living_street`, `unclassified`, `tertiary` (carro sai de casa, nao da rodovia).
2. Peso por `lengthM` (mais rua, mais casas). Sortear com o RNG da rodada (seed).
3. Zona sem aresta valida -> erro claro ("zona X nao tem ruas acessiveis").
4. Grafo efetivo da proposta pode tirar aresta de uma zona: re-sortear dentro da mesma zona com a mesma seed, e reportar.

## Ferramentas para o usuario

- Desenhar zona (poligono) ou escolher bairro pronto.
- Arrastar de zona para zona cria fluxo; painel para volume e horario.
- Presets: pico manha (bairros -> centro), pico tarde (centro -> bairros), saida de escola, evento. Preset = template de fluxos parametrizado por zonas que o usuario marca.
- Visualizacao: linhas de desejo (arcos zona -> zona com espessura pelo volume).

## Geracao automatica (P1)

Modelo gravitacional quando o usuario nao define fluxos:

- Producao por zona ~ comprimento de vias residenciais (ou populacao IBGE por setor censitario quando disponivel).
- Atracao ~ contagem de `amenity`, `shop`, `office`, `school` e `landuse=commercial|retail|industrial` do OSM.
- `T_ij = k * P_i * A_j * f(d_ij)`, com `f(d) = exp(-beta * d)` e `beta` calibravel. Normalizar pelo volume total escolhido.
- Marcar `source: 'generated'` e mostrar que e estimativa.

## Cenarios oficiais

`tb-scoring-ranking` define quais `DemandScenario` sao oficiais (`source: 'official'`). Esta skill gera e valida; nao decide ranking.
