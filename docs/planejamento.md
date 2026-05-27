# Traffic Better - Planejamento do Produto e Stack

## Visao

O Traffic Better e uma plataforma web colaborativa para simular, comparar e ranquear propostas de organizacao do transito urbano. A ideia central e permitir que qualquer pessoa selecione uma regiao da cidade em um mapa, visualize os sentidos atuais das vias, altere esses sentidos em uma interface simples e rode simulacoes com diferentes volumes de trafego, horarios e perfis de motoristas.

Cada proposta gera uma pontuacao. As melhores configuracoes entram em um ranking publico, permitindo descobrir alternativas de fluxo viario criadas de forma gratuita e colaborativa pela comunidade.

## Objetivos

- Permitir selecionar uma regiao em um mapa real.
- Importar ou consultar vias, sentidos originais e geometrias da regiao selecionada.
- Simular carros virtuais circulando nas vias.
- Configurar horarios de simulacao, como pico da manha, pico da tarde e periodos tranquilos.
- Configurar perfis de motoristas com comportamento definido em arquivos Markdown.
- Definir a porcentagem de cada perfil de motorista na simulacao.
- Permitir que usuarios alterem sentidos de vias de forma visual.
- Comparar o mapa original com o mapa modificado pelo usuario.
- Gerar pontuacao tecnica para cada simulacao.
- Criar ranking das melhores propostas por cidade, regiao e periodo simulado.

## Escopo do MVP

O MVP deve provar que e possivel selecionar uma area, carregar vias reais, alterar sentidos, rodar uma simulacao simplificada e gerar uma pontuacao comparavel.

### Incluido no MVP

- Autenticacao simples de usuarios.
- Tela com mapa interativo.
- Selecao de uma regiao por retangulo ou poligono.
- Importacao de vias usando OpenStreetMap.
- Representacao das vias como grafo direcionado.
- Visualizacao dos sentidos das vias.
- Edicao simples de sentido de via por clique.
- Cadastro de cenarios de simulacao.
- Simulador inicial em Rust com carros virtuais trafegando no grafo.
- Perfis de motorista lidos de arquivos `.md` versionados no projeto.
- Configuracao percentual dos perfis de motorista.
- Execucao assincrona de simulacoes.
- Pontuacao baseada em tempo medio de viagem, congestionamento, velocidade media e fluxo concluido.
- Ranking simples por regiao.

### Fora do MVP

- Simulacao fisica altamente realista.
- Semaforos complexos com temporizacao real.
- Integracao com sensores de transito em tempo real.
- Aplicativo mobile nativo.
- Modelos avancados de IA treinados com dados reais.
- Otimizacao automatica completa do mapa.

## Stack Proposta

### Frontend

- Next.js com App Router.
- TypeScript.
- React.
- Tailwind CSS para UI rapida e consistente.
- MapLibre GL JS para renderizacao de mapas vetoriais sem dependencia proprietaria.
- Turf.js para operacoes geoespaciais no cliente, como selecao, interseccao e calculos simples.
- TanStack Query para cache e sincronizacao de chamadas HTTP.
- Zustand ou estado local do React para estado de edicao do mapa.

### Backend Web

- Next.js API Routes ou Route Handlers para operacoes simples da aplicacao.
- Prisma como camada de acesso ao banco.
- MongoDB Atlas como banco principal.
- NextAuth.js ou Auth.js para autenticacao.

### Servico de Simulacao

- Rust para motor de simulacao.
- `axum` como framework HTTP leve e assincrono.
- `petgraph` para representacao e algoritmos no grafo direcionado.
- `rayon` para paralelizar a atualizacao dos agentes por passo de tempo.
- `serde` e `serde_json` para serializar e desserializar grafos, configuracoes e resultados.
- Sem GC: sem pausas durante simulacoes longas ou com muitos agentes.
- Worker de simulacao separado do frontend.
- Processamento assincrono com fila.
- Saida em JSON com metricas, eventos agregados e pontuacao final.

### Banco de Dados

- MongoDB Atlas.
- Prisma usando provider MongoDB.
- Colecoes para usuarios, regioes, mapas, simulacoes, resultados, rankings e perfis configurados.

### Fila e Jobs

- Redis com BullMQ no lado Node.js, ou integrado diretamente no simulador Rust via cliente Redis assincrono.
- Para o MVP, uma fila simples com status persistido no MongoDB pode ser suficiente.
- Evoluir para Redis quando houver necessidade de paralelismo, retry e controle de carga.

### Mapas e Dados Viarios

- OpenStreetMap como fonte inicial de vias.
- Overpass API para prototipacao e importacao sob demanda.
- Futuramente, pipeline proprio para importar dados OSM e reduzir dependencia da Overpass API.
- MapLibre com tiles publicos ou servidor proprio de tiles no futuro.

### Infraestrutura

- Vercel para o frontend Next.js no inicio.
- Fly.io, Render, Railway ou VPS para o servico Rust.
- MongoDB Atlas gerenciado.
- Redis Cloud, Upstash ou instancia propria quando a fila for necessaria.
- Docker para padronizar ambiente local e deploy do simulador.

### Observabilidade

- Logs estruturados em JSON no servico Rust com `tracing`.
- Sentry para erros no frontend e backend web.
- Metricas basicas de simulacao: tempo de execucao, numero de carros, regioes processadas e falhas.
- Painel administrativo futuro para acompanhar uso e custo por simulacao.

## Arquitetura Geral

```text
Usuario
  -> Next.js Web App
    -> API Next.js / Prisma
      -> MongoDB Atlas
    -> Servico Rust de Simulacao
      -> MongoDB Atlas
      -> Redis/Fila opcional
    -> OpenStreetMap / Overpass API
```

## Modulos Principais

### Editor de Mapa

Responsavel por exibir a regiao selecionada, vias originais, sentidos atuais e alteracoes feitas pelo usuario.

Funcionalidades esperadas:

- Selecao de area no mapa.
- Carregamento das vias dentro da area.
- Destaque visual para mao unica, mao dupla e vias sem sentido definido.
- Clique em uma via para alternar sentido.
- Botao para restaurar via ao estado original.
- Salvamento de uma proposta de mapa.

### Importador OSM

Responsavel por converter dados do OpenStreetMap em um grafo interno.

Responsabilidades:

- Buscar `ways` e `nodes` da area selecionada.
- Identificar tags como `oneway`, `highway`, `maxspeed` e `lanes`.
- Converter vias em arestas direcionadas.
- Preservar geometria para renderizacao no mapa.
- Criar nos do grafo em cruzamentos e pontos de decisao.

### Motor de Simulacao

Servico em Rust responsavel por executar carros virtuais no grafo.

Responsabilidades:

- Receber mapa, configuracao de trafego e perfis de motorista.
- Criar veiculos virtuais de acordo com volume e porcentagem por perfil.
- Definir origem e destino dos veiculos dentro da regiao.
- Simular deslocamento em passos discretos de tempo.
- Aplicar regras de comportamento por perfil.
- Calcular congestionamento por segmento.
- Registrar metricas agregadas.
- Retornar pontuacao.

### Perfis de Motoristas

Cada perfil de motorista pode ser descrito em um arquivo Markdown. No MVP, o Markdown deve ser usado como especificacao humana do comportamento, e os parametros executaveis devem ser extraidos de um bloco estruturado em YAML.

Exemplo:

````md
# Motorista Cauteloso

Motorista que evita aceleracoes fortes, mantem maior distancia de seguranca e tende a respeitar limites de velocidade.

```yaml
id: cautious
name: Motorista Cauteloso
speedFactor: 0.85
reactionTimeMs: 900
minGapMeters: 4.5
laneChangeAggressiveness: 0.2
routeRiskTolerance: 0.1
```
````

Parametros iniciais sugeridos:

- `speedFactor`: multiplicador de velocidade desejada.
- `reactionTimeMs`: tempo de reacao.
- `minGapMeters`: distancia minima de seguranca.
- `laneChangeAggressiveness`: agressividade para troca de faixa ou ultrapassagem futura.
- `routeRiskTolerance`: tolerancia a rotas com maior chance de congestionamento.

### Configuracao de Simulacao

Uma simulacao deve conter:

- Regiao selecionada.
- Versao do mapa usada.
- Periodo simulado.
- Duracao virtual da simulacao.
- Volume de veiculos.
- Distribuicao percentual dos perfis de motoristas.
- Estrategia de origem e destino.
- Seed aleatoria para reprodutibilidade.

Exemplo de distribuicao:

```json
{
  "period": "rush_morning",
  "vehicleCount": 5000,
  "durationMinutes": 120,
  "driverProfiles": [
    { "profileId": "cautious", "percentage": 35 },
    { "profileId": "normal", "percentage": 45 },
    { "profileId": "aggressive", "percentage": 20 }
  ]
}
```

## Pontuacao

A pontuacao deve ser simples no MVP e evoluir com o tempo.

Metricas iniciais:

- Tempo medio de viagem.
- Percentual de veiculos que chegaram ao destino.
- Velocidade media geral.
- Tempo total parado.
- Indice de congestionamento por via.
- Penalidade por rotas inviaveis ou vias desconectadas.

Formula inicial sugerida:

```text
score =
  completedTripsWeight
  - averageTravelTimePenalty
  - stoppedTimePenalty
  - congestionPenalty
  - disconnectedGraphPenalty
```

O ranking deve guardar tambem as metricas, nao apenas o numero final, para permitir auditoria e comparacao.

## Modelo de Dados Inicial

### User

- `id`
- `name`
- `email`
- `image`
- `createdAt`

### Region

- `id`
- `name`
- `city`
- `state`
- `country`
- `polygon`
- `createdById`
- `createdAt`

### RoadNetwork

- `id`
- `regionId`
- `source`
- `sourceVersion`
- `nodes`
- `edges`
- `createdAt`

### MapProposal

- `id`
- `regionId`
- `baseRoadNetworkId`
- `createdById`
- `name`
- `description`
- `edgeOverrides`
- `createdAt`

### DriverProfile

- `id`
- `slug`
- `name`
- `markdownPath`
- `parameters`
- `enabled`

### Simulation

- `id`
- `mapProposalId`
- `createdById`
- `status`
- `period`
- `vehicleCount`
- `durationMinutes`
- `profileDistribution`
- `seed`
- `createdAt`
- `startedAt`
- `finishedAt`

### SimulationResult

- `id`
- `simulationId`
- `score`
- `metrics`
- `edgeMetrics`
- `summary`
- `createdAt`

### RankingEntry

- `id`
- `regionId`
- `mapProposalId`
- `simulationId`
- `score`
- `period`
- `createdAt`

## Fluxo do Usuario

1. Usuario acessa a aplicacao.
2. Usuario escolhe uma cidade ou navega pelo mapa.
3. Usuario seleciona uma regiao.
4. Sistema importa vias e sentidos originais.
5. Usuario visualiza o transito original.
6. Usuario roda uma simulacao base.
7. Usuario altera sentidos de vias no editor.
8. Usuario escolhe configuracao de horario e perfis de motoristas.
9. Usuario roda a simulacao da proposta.
10. Sistema gera metricas e pontuacao.
11. Proposta entra no ranking da regiao.

## Decisoes Tecnicas Importantes

### Por que Rust para simulacao

Rust e a melhor opcao para simulacao CPU-bound com muitos agentes. Sem garbage collector, sem pausas durante o loop de simulacao. `petgraph` oferece representacao eficiente de grafos direcionados com algoritmos prontos como Dijkstra e BFS. `rayon` permite paralelizar a atualizacao dos agentes por passo de tempo em duas linhas. A performance e comparavel a C++ com seguranca de memoria em tempo de compilacao. `axum` entrega uma API HTTP simples e assincrona com a mesma facilidade que Go.

### Por que MongoDB Atlas

O projeto tem muitos dados semi-estruturados, como geometrias, grafos, configuracoes de simulacao e metricas. MongoDB facilita iterar rapido no modelo durante o MVP.

### Por que MapLibre

MapLibre evita dependencia fechada e permite evoluir para tiles proprios. Isso combina com a proposta aberta e colaborativa do projeto.

### Por que Markdown para perfis

Markdown permite que perfis sejam legiveis por humanos, versionados e revisados facilmente. Para execucao confiavel, o comportamento deve ser representado tambem por parametros estruturados dentro do arquivo.

## Riscos e Mitigacoes

- Dados OSM podem estar incompletos: exibir aviso de qualidade dos dados e permitir correcao manual.
- Overpass API tem limites: usar cache no MongoDB e evoluir para importacao propria.
- Simulacao pode ficar cara: limitar area, numero de veiculos e duracao no MVP.
- Ranking pode ser manipulado: salvar seed, parametros e mapa usado para auditoria.
- Interface de edicao pode ficar complexa: comecar apenas com troca de sentido por clique.
- Perfis em linguagem natural podem ser ambiguos: usar YAML estruturado como fonte executavel.

## Roadmap Resumido

### Fase 1 - Fundacao

- Criar monorepo ou estrutura de apps.
- Configurar Next.js, Prisma, MongoDB Atlas e autenticacao.
- Configurar servico Rust com endpoint de health check.

### Fase 2 - Mapa e OSM

- Integrar MapLibre.
- Selecionar regiao.
- Buscar dados OSM.
- Converter vias para grafo.
- Renderizar sentidos das vias.

### Fase 3 - Editor de Propostas

- Alterar sentido de vias.
- Salvar proposta.
- Validar conectividade minima.

### Fase 4 - Simulador MVP

- Implementar simulacao em passos discretos em Rust.
- Criar veiculos virtuais.
- Aplicar perfis de motorista.
- Usar rayon para paralelizar atualizacao dos agentes.
- Gerar metricas e score.

### Fase 5 - Ranking e Compartilhamento

- Criar ranking por regiao.
- Exibir comparacao com mapa original.
- Permitir compartilhar propostas.

### Fase 6 - Melhorias

- Semaforos.
- Pedestres e transporte publico.
- Dados reais de fluxo.
- Otimizacao automatica de propostas.
- Replays visuais da simulacao.
