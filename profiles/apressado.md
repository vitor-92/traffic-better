# Motorista apressado

Anda ate ~20% acima do limite, distancia curta e troca de faixa para ganhar tempo.

Corresponde a faixa de infracao mais comum no Brasil (ate 20% acima do limite).

```yaml
id: apressado
name: Motorista apressado
summary: "Ate 20% acima do limite, distancia curta"
defaultShare: 25
vClass: passenger
lengthM: 4.5
speedFactor: 1.1
speedDev: 0.05
sigma: 0.4
tauS: 0.9
minGapM: 2.0
accel: 3.0
decel: 5.0
actionStepS: 1.0
impatience: 0.4
driveAfterRedS: -1
lcAssertive: 1.5
lcCooperative: 0.7
lcSpeedGain: 2.0
reroutingProbability: 0.15
sources:
  - "Senatran via vrum.com.br (2026): excesso de velocidade ~45,8% das infracoes em 2025 e 47,1% em 2024; faixa mais frequente ate 20% acima do limite"
  - "Anuario PRF 2024: excesso de velocidade ~90% das autuacoes em rodovias federais, maioria ate 20% acima"
  - "Zapay 1o tri 2024: avancar sinal vermelho e a 2a infracao mais comum (4,7%)"
  - "Treiber & Kesting, Traffic Flow Dynamics (2013): headway desejado ~1,5 s e o principal diferenciador de estilo"
  - "Defaults SUMO vClass passenger (Krauss): accel 2,6; decel 4,5; sigma 0,5; tau 1,0; minGap 2,5"
```
