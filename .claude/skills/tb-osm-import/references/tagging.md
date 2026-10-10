# Interpretacao de tags OSM (carros)

## Acesso e sentido

Precedencia:

1. Acesso: `motor_vehicle` > `vehicle` > `access`. `no` remove. `private`/`destination` mantem com flag `restricted`.
2. Sentido explicito: `oneway:motor_vehicle` > `oneway:vehicle` > `oneway`.
   - `yes|true|1` -> so forward. `-1|reverse` -> so backward. `no|false|0` -> mao dupla.
   - `reversible|alternating` -> mao dupla + flag `reversible`.
   - Outro valor -> mao dupla + flag `unknown-oneway-value`.
3. Implicito (sem tag explicita): `junction=roundabout|circular`, `highway=motorway` -> forward. `*_link` sem tag -> mao dupla + flag `link-without-oneway`.
4. Por sentido: `motor_vehicle:forward=no`, `vehicle:backward=no` etc. removem aquele sentido.
5. Ignorar para carros: `oneway:bicycle`, `oneway:bus`, `oneway:psv`.
6. `oneway:conditional` sem `oneway` -> flag `conditional`.

```ts
export type Tags = Record<string, string | undefined>;
export type CarAccess = { forward: boolean; backward: boolean; flags: string[] };

const YES = new Set(['yes', 'true', '1']);
const REVERSE = new Set(['-1', 'reverse']);
const NO = new Set(['no', 'false', '0']);
const norm = (v?: string) => v?.trim().toLowerCase();

export function carAccess(tags: Tags): CarAccess {
  const flags: string[] = [];
  const access = norm(tags.motor_vehicle ?? tags.vehicle ?? tags.access);
  if (access === 'no') return { forward: false, backward: false, flags };
  if (access === 'private' || access === 'destination') flags.push('restricted');

  const ow = norm(tags['oneway:motor_vehicle'] ?? tags['oneway:vehicle'] ?? tags.oneway);
  let forward = true;
  let backward = true;

  if (ow && YES.has(ow)) backward = false;
  else if (ow && REVERSE.has(ow)) forward = false;
  else if (ow && NO.has(ow)) { /* mao dupla explicita */ }
  else if (ow === 'reversible' || ow === 'alternating') flags.push('reversible');
  else if (ow) flags.push('unknown-oneway-value');
  else if (tags.junction === 'roundabout' || tags.junction === 'circular' || tags.highway === 'motorway') backward = false;
  else if (tags.highway?.endsWith('_link')) flags.push('link-without-oneway');

  if (tags.oneway === undefined && tags['oneway:conditional']) flags.push('conditional');

  for (const mode of ['motor_vehicle', 'vehicle']) {
    if (norm(tags[`${mode}:forward`]) === 'no') forward = false;
    if (norm(tags[`${mode}:backward`]) === 'no') backward = false;
  }
  return { forward, backward, flags };
}
```

Se o import for em Rust (D3), portar com a mesma tabela de testes.

## Tabela minima de testes

| Tags | forward | backward | flags |
|------|---------|----------|-------|
| `highway=residential` | true | true | - |
| `oneway=yes` | true | false | - |
| `oneway=-1` | false | true | - |
| `junction=roundabout` | true | false | - |
| `junction=roundabout, oneway=no` | true | true | - |
| `highway=motorway` | true | false | - |
| `highway=primary_link` | true | true | link-without-oneway |
| `access=no, motor_vehicle=yes` | true | true | - |
| `access=no` | false | false | - |
| `motor_vehicle=destination` | true | true | restricted |
| `oneway=yes, oneway:bicycle=no` | true | false | - |
| `oneway=reversible` | true | true | reversible |
| `oneway=YES ` (caixa e espaco) | true | false | - |
| `vehicle:backward=no` | true | false | - |

## Velocidade (`maxspeed`)

- Numero puro = km/h. `"30 mph"` -> converter. `none`/`signals`/`walk` -> default da classe com flag.
- `BR:urban` -> default urbano da classe. `BR:rural` -> default rural.
- Sem tag -> default por `highway` com flag `speed-estimated`. Base CTB art. 61 (urbano):

| highway | km/h |
|---------|------|
| motorway, trunk | 80 |
| primary, secondary | 60 |
| tertiary, unclassified | 40 |
| residential, living_street | 30 |
| `*_link` | classe pai - 20 |

`maxspeed:forward`/`maxspeed:backward` sobrescrevem por sentido.

## Faixas (`lanes`)

- `lanes:forward`/`lanes:backward` quando existirem.
- Mao unica: `lanes` inteiro no sentido trafegavel.
- Mao dupla com so `lanes`: dividir; impar -> maior metade no forward.
- Sem tag -> 1 por sentido (`residential`, `tertiary`), 2 por sentido (`primary`, `trunk`), com flag `lanes-estimated`.

## Filtro de highway

Incluir: `motorway trunk primary secondary tertiary unclassified residential living_street` e `*_link`.
Excluir: `service track footway path cycleway pedestrian steps construction proposed` e `area=yes`.
`service` opcional so em area pequena (modo detalhado).
