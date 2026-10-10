# Perfis de motorista

Cada arquivo `*.md` descreve um perfil e tem um bloco `yaml` validado pelo schema `DriverProfileSchema` (`packages/core/src/profiles.ts`). Perfil invalido derruba a carga com erro claro.

- `defaultShare` de todos os perfis soma 100 (mix padrao do ranking oficial).
- Parametros viram `vType` do SUMO (modelo Krauss). Ver ADR `docs/adr/0007-perfis-de-motorista-baseados-em-dados.md` para as fontes e a calibracao do mix.
