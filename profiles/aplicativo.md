# Motorista de aplicativo (Waze/Uber)

Segue o app: refaz a rota com frequencia quando o transito muda, levemente acima do limite.

Captura o efeito de rotas alternativas por bairros quando avenidas congestionam.

```yaml
id: aplicativo
name: Motorista de aplicativo (Waze/Uber)
summary: "Refaz rota pelo app, levemente acima do limite"
defaultShare: 7
vClass: passenger
lengthM: 4.5
speedFactor: 1.05
speedDev: 0.05
sigma: 0.4
tauS: 1.0
minGapM: 2.0
accel: 2.6
decel: 4.5
actionStepS: 1.0
impatience: 0.3
driveAfterRedS: -1
lcAssertive: 1.2
lcCooperative: 0.8
lcSpeedGain: 1.5
reroutingProbability: 0.9
sources:
  - "Senatran via vrum.com.br (2026): excesso de velocidade ~45,8% das infracoes em 2025 e 47,1% em 2024; faixa mais frequente ate 20% acima do limite"
  - "Anuario PRF 2024: excesso de velocidade ~90% das autuacoes em rodovias federais, maioria ate 20% acima"
  - "Zapay 1o tri 2024: avancar sinal vermelho e a 2a infracao mais comum (4,7%)"
  - "Treiber & Kesting, Traffic Flow Dynamics (2013): headway desejado ~1,5 s e o principal diferenciador de estilo"
  - "Defaults SUMO vClass passenger (Krauss): accel 2,6; decel 4,5; sigma 0,5; tau 1,0; minGap 2,5"
```
