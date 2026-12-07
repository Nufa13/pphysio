// GitHub Pages serves 404.html for unknown paths. Copying the built
// index.html there lets client-side routes survive a hard refresh.
import { copyFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const dist = resolve('dist');
const index = resolve(dist, 'index.html');
const notFound = resolve(dist, '404.html');

if (!existsSync(index)) {
  console.error('dist/index.html not found — run vite build first.');
  process.exit(1);
}

copyFileSync(index, notFound);
console.log('Created dist/404.html for SPA deep-link refreshes.');
