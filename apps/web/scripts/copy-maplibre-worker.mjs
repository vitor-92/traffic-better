// Copia o worker do MapLibre 6 (ESM, arquivo separado) para public/, servido em /maplibre-gl-worker.mjs.
// O bundler do Next reescreve import.meta.url, entao o caminho padrao do MapLibre nao funciona.
import { copyFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const pkgDir = dirname(require.resolve('maplibre-gl/package.json'));
mkdirSync(join(here, '..', 'public'), { recursive: true });
copyFileSync(join(pkgDir, 'dist', 'maplibre-gl-worker.mjs'), join(here, '..', 'public', 'maplibre-gl-worker.mjs'));
console.log('maplibre-gl-worker.mjs copiado para public/');
