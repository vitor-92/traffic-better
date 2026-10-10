# Motorista tipico

Comportamento medio: parametros padrao do SUMO para carro de passeio, velocidade em torno do limite.

Base de comparacao dos outros perfis.

```yaml
id: normal
name: Motorista tipico
summary: "Em torno do limite, parametros de referencia"
defaultShare: 35
vClass: passenger
lengthM: 4.5
speedFactor: 1.0
speedDev: 0.08
sigma: 0.5
tauS: 1.2
minGapM: 2.5
accel: 2.6
decel: 4.5
actionStepS: 1.0
impatience: 0.1
driveAfterRedS: -1
lcAssertive: 1.0
lcCooperative: 1.0
lcSpeedGain: 1.0
reroutingProbability: 0.1
sources:
  - "Senatran via vrum.com.br (2026): excesso de velocidade ~45,8% das infracoes em 2025 e 47,1% em 2024; faixa mais frequente ate 20% acima do limite"
  - "Anuario PRF 2024: excesso de velocidade ~90% das autuacoes em rodovias federais, maioria ate 20% acima"
  - "Zapay 1o tri 2024: avancar sinal vermelho e a 2a infracao mais comum (4,7%)"
  - "Treiber & Kesting, Traffic Flow Dynamics (2013): headway desejado ~1,5 s e o principal diferenciador de estilo"
  - "Defaults SUMO vClass passenger (Krauss): accel 2,6; decel 4,5; sigma 0,5; tau 1,0; minGap 2,5"
```
