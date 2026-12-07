// Copies the static game into dist/ for GitHub Pages. No bundler: the game is plain ES modules.
import { cpSync, rmSync, mkdirSync, existsSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
for (const item of ['index.html', 'src', 'assets']) {
  const from = join(root, item);
  if (existsSync(from)) cpSync(from, join(dist, item), { recursive: true });
}
writeFileSync(join(dist, '.nojekyll'), '');
console.log('Built dist/');
