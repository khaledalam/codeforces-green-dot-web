// Assembles dist/web and dist/extension from src. No dependencies.
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

process.chdir(new URL('..', import.meta.url).pathname);
rmSync('dist', { recursive: true, force: true });
const body = readFileSync('src/shared/body.html', 'utf8');

for (const [target, page] of [['web', 'index.html'], ['extension', 'popup.html']]) {
  const out = `dist/${target}`;
  mkdirSync(`${out}/shared`, { recursive: true });
  cpSync(`src/${target}`, out, { recursive: true });
  cpSync('src/icons', `${out}/icons`, { recursive: true });
  for (const f of ['api.js', 'app.css', 'app.js', 'charts.js', 'core.js', 'native.js', 'store.js']) cpSync(`src/shared/${f}`, `${out}/shared/${f}`);
  cpSync('src/shared/privacy.html', `${out}/privacy.html`);
  writeFileSync(`${out}/${page}`, readFileSync(`${out}/${page}`, 'utf8').replace('<!--app-->', () => body));
}

const files = readdirSync('dist/web', { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile() && f.name !== 'sw.js')
  .map((f) => `${f.parentPath}/${f.name}`.replace('dist/web/', '')).sort();
const hash = createHash('sha256');
for (const f of files) hash.update(f).update(readFileSync(`dist/web/${f}`));
const sw = readFileSync('dist/web/sw.js', 'utf8')
  .replace('__VERSION__', hash.digest('hex').slice(0, 12))
  .replace('__FILES__', JSON.stringify(['./', ...files]));
writeFileSync('dist/web/sw.js', sw);

const { version } = JSON.parse(readFileSync('src/extension/manifest.json', 'utf8'));
execFileSync('zip', ['-qr', `../codeforces-green-dot-${version}.zip`, '.'], { cwd: 'dist/extension' });
console.log(`Built dist/web, dist/extension and dist/codeforces-green-dot-${version}.zip`);
