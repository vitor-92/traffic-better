# Motorista inexperiente ou idoso

Reacao mais lenta, aceleracao e frenagem suaves, mantem distancia grande e evita trocar de faixa.

Modela tempo de reacao maior com passo de acao de 1,5 s.

```yaml
id: inexperiente
name: Motorista inexperiente ou idoso
summary: "Reacao lenta, abaixo do limite"
defaultShare: 7
vClass: passenger
lengthM: 4.5
speedFactor: 0.85
speedDev: 0.06
sigma: 0.6
tauS: 1.8
minGapM: 3.0
accel: 1.5
decel: 3.0
actionStepS: 1.5
impatience: 0
driveAfterRedS: -1
lcAssertive: 0.6
lcCooperative: 1.0
lcSpeedGain: 0.3
reroutingProbability: 0
sources:
  - "Senatran via vrum.com.br (2026): excesso de velocidade ~45,8% das infracoes em 2025 e 47,1% em 2024; faixa mais frequente ate 20% acima do limite"
  - "Anuario PRF 2024: excesso de velocidade ~90% das autuacoes em rodovias federais, maioria ate 20% acima"
  - "Zapay 1o tri 2024: avancar sinal vermelho e a 2a infracao mais comum (4,7%)"
  - "Treiber & Kesting, Traffic Flow Dynamics (2013): headway desejado ~1,5 s e o principal diferenciador de estilo"
  - "Defaults SUMO vClass passenger (Krauss): accel 2,6; decel 4,5; sigma 0,5; tau 1,0; minGap 2,5"
```
