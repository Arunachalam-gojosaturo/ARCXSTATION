/**
 * Automated verification script for ARCXSTATION.
 * Checks JS syntax, JSON validity, required integrations/URLs,
 * removal of old SK Vision demo media, and absence of hardcoded secrets.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd();
const errors = [];

function walk(dir, acc = []) {
  for (const entry of fs.readdirSync(dir)) {
    if (entry === 'node_modules' || entry === '.git' || entry === 'backup' || entry === 'www') continue;
    const full = path.join(dir, entry);
    const st = fs.statSync(full);
    if (st.isDirectory()) walk(full, acc);
    else acc.push(full);
  }
  return acc;
}

const files = walk(ROOT);
const jsFiles = files.filter(f => f.endsWith('.js') || f.endsWith('.mjs'));
const jsonFiles = files.filter(f => f.endsWith('.json'));

// 1. JS syntax checks
for (const f of jsFiles) {
  try {
    execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' });
  } catch (err) {
    errors.push(`Syntax error in ${path.relative(ROOT, f)}: ${err.stderr?.toString() || err.message}`);
  }
}

// 2. JSON validity checks
for (const f of jsonFiles) {
  try {
    JSON.parse(fs.readFileSync(f, 'utf8'));
  } catch (err) {
    errors.push(`Invalid JSON in ${path.relative(ROOT, f)}: ${err.message}`);
  }
}

// 3. Required URLs & branding checks
const configTxt = fs.readFileSync(path.join(ROOT, 'js/config.js'), 'utf8');
const mustHave = [
  'ARCXSTATION',
  'IMMERSIVE PERSONAL COMPUTING ENVIRONMENT',
  '6ubwzk54oWADPq1er4kg4W',
  '_e2zsZGYQ_g',
  'SIENNA SPIRO - The End Of The World',
  'Arunachalam-gojosaturo',
  'com.arcxstation.app'
];
for (const needle of mustHave) {
  if (!configTxt.includes(needle)) errors.push(`Missing required config value: ${needle}`);
}

// 4. Verify old SK Vision demo media & references removed from active code
const forbidden = [
  'aqz-KE-bpKQ',
  '37i9dQZF1DXcBWIGoYBM5M',
  'raw.githack.com/Sudhakaran7/SK-Vision',
  'skvision-cast-',
  'AIzaSy',
  'sk-proj-'
];
const activeSource = files.filter(f => /\.(js|mjs|html|css|kt)$/.test(f) && !f.endsWith('check-code.mjs'));
for (const f of activeSource) {
  const txt = fs.readFileSync(f, 'utf8');
  for (const bad of forbidden) {
    if (txt.includes(bad)) errors.push(`Forbidden legacy/secret token "${bad}" found in ${path.relative(ROOT, f)}`);
  }
}

// 5. Verify LUNA was never renamed to FRIDAY in code
for (const f of activeSource) {
  const txt = fs.readFileSync(f, 'utf8');
  if (/\bFRIDAY\b/.test(txt) && !f.endsWith('check-code.mjs')) {
    errors.push(`Unexpected "FRIDAY" reference in ${path.relative(ROOT, f)}`);
  }
}

// 6. Verify backup exists
if (!fs.existsSync(path.join(ROOT, 'backup/sk-vision-original/index.html'))) {
  errors.push('Original SK Vision backup missing at backup/sk-vision-original/index.html');
}

if (errors.length) {
  console.error('ARCXSTATION CHECK FAILED:\n' + errors.map(e => ' - ' + e).join('\n'));
  process.exit(1);
}
console.log(`PASS: ${jsFiles.length} JS/MJS files syntax-checked, ${jsonFiles.length} JSON files validated, all brand/media/security assertions passed.`);
