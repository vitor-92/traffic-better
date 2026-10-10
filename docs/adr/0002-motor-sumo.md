# 0002 - Motor de simulacao do MVP: Eclipse SUMO

- Status: aceito
- Data: 2026-10-10
- Decisao relacionada: D2

## Contexto

- O MVP precisa de controle de cruzamento (semaforo, preferencia), restricoes de conversao, re-roteamento e estilos de motorista variados. Escrever isso do zero em Rust levaria meses antes do primeiro numero confiavel.
- Toolchain Rust nao esta instalada na maquina de desenvolvimento.
- `eclipse-sumo` 1.28.0 esta publicado no PyPI com binarios para Windows, Linux e macOS (`pip install eclipse-sumo`), sem compilar.
- SUMO e open source (EPL-2.0), validado academicamente, com car-following IDM/Krauss, troca de faixa, modelo de juncao, semaforos, `--mesosim` e saidas `tripinfo`/`edgeData`. O `vType` tem parametros de comportamento: `speedFactor`, `speedDev`, `sigma` (imperfeicao), `tau` (headway), `accel`, `decel`, `minGap`, `impatience`, `jmDriveAfterRedTime`, `lcAssertive`, `lcCooperative`.

## Opcoes consideradas

1. Motor Rust proprio: controle total, maior performance teorica; sem toolchain, alto risco e prazo.
2. Motor TypeScript proprio simplificado: rapido de comecar, pouco realismo, dificil de defender o resultado.
3. SUMO como processo externo: realismo e validacao prontos; dependencia binaria.

## Decisao

SUMO 1.28 (pip `eclipse-sumo`, venv do projeto `.venv`) chamado pelo worker. A rede SUMO e gerada do nosso grafo efetivo (plain XML + `netconvert`), nao do OSM bruto, para que mapa e simulacao usem as mesmas regras de sentido.

## Consequencias

- Worker depende de `netconvert` e `sumo` no PATH ou em `SUMO_BIN`.
- `engineVersion` grava a versao do SUMO.
- Motor Rust vira P2, validado contra o SUMO.

## Como reverter

O contrato `SimulationInput`/`SimulationResult` e independente do motor. Trocar o motor e reimplementar `apps/worker/src/sim/`.
