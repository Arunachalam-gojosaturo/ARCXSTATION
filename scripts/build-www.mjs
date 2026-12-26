/**
 * Packages the ARCXSTATION web app cleanly into ./www for Capacitor Android builds.
 * Excludes backups, markdown docs, scripts, android/, and node_modules/.
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const OUT = path.join(ROOT, 'www');
const INCLUDE = ['index.html', 'cast.html', 'css', 'js', 'assets'];

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

function copyRecursive(src, dst) {
  const st = fs.statSync(src);
  if (st.isDirectory()) {
    fs.mkdirSync(dst, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      copyRecursive(path.join(src, entry), path.join(dst, entry));
    }
  } else {
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
  }
}

for (const item of INCLUDE) {
  const src = path.join(ROOT, item);
  if (!fs.existsSync(src)) throw new Error(`Missing build input: ${item}`);
  copyRecursive(src, path.join(OUT, item));
}

console.log('ARCXSTATION web bundle built -> ./www');
