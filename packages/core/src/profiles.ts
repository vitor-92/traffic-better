import { parse as parseYaml } from 'yaml';
import { z } from 'zod';
import type { ProfileMix } from './types';

/** Parametros mapeados 1:1 para vType do SUMO (modelo Krauss). */
export const DriverProfileSchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9-]*$/),
  name: z.string().min(1),
  summary: z.string().min(1),
  defaultShare: z.number().min(0).max(100),
  vClass: z.enum(['passenger', 'truck', 'bus']).default('passenger'),
  lengthM: z.number().min(2).max(25).default(4.5),
  speedFactor: z.number().min(0.5).max(1.6), // velocidade desejada = limite * fator
  speedDev: z.number().min(0).max(0.4), // variacao individual do fator
  sigma: z.number().min(0).max(1), // imperfeicao do motorista (Krauss)
  tauS: z.number().min(0.3).max(3), // headway desejado
  minGapM: z.number().min(0.5).max(6),
  accel: z.number().min(0.3).max(4),
  decel: z.number().min(1).max(7),
  actionStepS: z.number().min(0.5).max(2).default(1), // tempo de reacao
  impatience: z.number().min(0).max(1).default(0),
  driveAfterRedS: z.number().min(-1).max(5).default(-1), // -1 = respeita o vermelho
  lcAssertive: z.number().min(0.5).max(5).default(1),
  lcCooperative: z.number().min(0).max(1).default(1),
  lcSpeedGain: z.number().min(0).max(5).default(1),
  reroutingProbability: z.number().min(0).max(1).default(0.1),
  sources: z.array(z.string()).default([]),
});
export type DriverProfile = z.infer<typeof DriverProfileSchema>;

/** Le um perfil de um arquivo Markdown com bloco ```yaml. Erro claro se invalido. */
export function parseProfileMarkdown(md: string, file = 'perfil'): DriverProfile {
  const m = md.match(/```ya?ml\r?\n([\s\S]*?)```/);
  if (!m) throw new Error(`${file}: bloco yaml nao encontrado`);
  const parsed = DriverProfileSchema.safeParse(parseYaml(m[1]));
  if (!parsed.success) {
    throw new Error(`${file}: perfil invalido: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
  }
  return parsed.data;
}

export function defaultMix(profiles: DriverProfile[]): ProfileMix {
  return Object.fromEntries(profiles.map((p) => [p.id, p.defaultShare]));
}

export function validateMix(mix: ProfileMix, profiles: DriverProfile[]): string | null {
  const ids = new Set(profiles.map((p) => p.id));
  for (const k of Object.keys(mix)) if (!ids.has(k)) return `perfil desconhecido: ${k}`;
  const sum = Object.values(mix).reduce((a, b) => a + b, 0);
  if (Math.abs(sum - 100) > 0.5) return `percentuais somam ${sum.toFixed(1)}, devem somar 100`;
  if (Object.values(mix).some((v) => v < 0)) return 'percentual negativo';
  return null;
}
