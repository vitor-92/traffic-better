# Motorista agressivo

Acima de 20% do limite, cola no carro da frente, forca passagem e as vezes avanca o vermelho.

Parcela pequena, ligada as faixas de multa acima de 20% e ao avanco de sinal.

```yaml
id: agressivo
name: Motorista agressivo
summary: "+25% do limite, cola no da frente, avanca vermelho"
defaultShare: 8
vClass: passenger
lengthM: 4.5
speedFactor: 1.25
speedDev: 0.08
sigma: 0.3
tauS: 0.6
minGapM: 1.5
accel: 3.5
decel: 6.0
actionStepS: 0.5
impatience: 0.9
driveAfterRedS: 2
lcAssertive: 3.0
lcCooperative: 0.2
lcSpeedGain: 3.0
reroutingProbability: 0.2
sources:
  - "Senatran via vrum.com.br (2026): excesso de velocidade ~45,8% das infracoes em 2025 e 47,1% em 2024; faixa mais frequente ate 20% acima do limite"
  - "Anuario PRF 2024: excesso de velocidade ~90% das autuacoes em rodovias federais, maioria ate 20% acima"
  - "Zapay 1o tri 2024: avancar sinal vermelho e a 2a infracao mais comum (4,7%)"
  - "Treiber & Kesting, Traffic Flow Dynamics (2013): headway desejado ~1,5 s e o principal diferenciador de estilo"
  - "Defaults SUMO vClass passenger (Krauss): accel 2,6; decel 4,5; sigma 0,5; tau 1,0; minGap 2,5"
```
