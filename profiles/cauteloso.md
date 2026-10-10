# Motorista cauteloso

Mantem distancia maior, anda abaixo do limite e acelera devagar. Raramente muda de faixa.

Representa a parcela que nao aparece nas estatisticas de multa por velocidade.

```yaml
id: cauteloso
name: Motorista cauteloso
summary: "Abaixo do limite, distancia grande, acelera devagar"
defaultShare: 15
vClass: passenger
lengthM: 4.5
speedFactor: 0.9
speedDev: 0.05
sigma: 0.3
tauS: 1.6
minGapM: 3.0
accel: 1.8
decel: 3.5
actionStepS: 1.0
impatience: 0
driveAfterRedS: -1
lcAssertive: 0.8
lcCooperative: 1.0
lcSpeedGain: 0.5
reroutingProbability: 0.05
sources:
  - "Senatran via vrum.com.br (2026): excesso de velocidade ~45,8% das infracoes em 2025 e 47,1% em 2024; faixa mais frequente ate 20% acima do limite"
  - "Anuario PRF 2024: excesso de velocidade ~90% das autuacoes em rodovias federais, maioria ate 20% acima"
  - "Zapay 1o tri 2024: avancar sinal vermelho e a 2a infracao mais comum (4,7%)"
  - "Treiber & Kesting, Traffic Flow Dynamics (2013): headway desejado ~1,5 s e o principal diferenciador de estilo"
  - "Defaults SUMO vClass passenger (Krauss): accel 2,6; decel 4,5; sigma 0,5; tau 1,0; minGap 2,5"
```
