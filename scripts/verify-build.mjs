import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const errors = [];

function walkJsFiles(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkJsFiles(full, out);
    else if (entry.name.endsWith('.js') || entry.name.endsWith('.mjs')) out.push(full);
  }
  return out;
}

// 1. Check JS/MJS syntax across repository
for (const file of walkJsFiles(ROOT)) {
  try {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
  } catch (err) {
    errors.push(
      `Syntax error in ${path.relative(ROOT, file)}: ${err.stderr?.toString() || err.message}`
    );
  }
}

// 2. Verify required branding & static assets exist
const requiredFiles = [
  'public/index.html',
  'public/manifest.webmanifest',
  'public/styles/tokens.css',
  'public/styles/main.css',
  'public/assets/brand-mark.svg',
  'public/assets/icon.svg',
  'public/assets/favicon.svg',
  'public/assets/favicon.ico',
  'public/assets/favicon-32.png',
  'public/assets/apple-touch-icon.png',
  'public/assets/icon-192.png',
  'public/assets/icon-512.png',
  'public/assets/logo.svg',
  'public/assets/logo-dark.svg',
  'public/assets/logo-light.svg',
  'public/assets/og-preview.png',
  'public/assets/og-preview.webp',
  'docs/assets/readme-hero.svg',
  'docs/sample-playbook.pdf',
];

for (const rel of requiredFiles) {
  if (!existsSync(path.join(ROOT, rel))) {
    errors.push(`Missing required asset: ${rel}`);
  }
}

// 3. Static XSS sink & CSP inline-style guard on HTML and client source
const indexHtml = readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
if (/\sstyle\s*=/.test(indexHtml) || /\son[a-z]+\s*=/i.test(indexHtml)) {
  errors.push('Forbidden inline style or event handler attribute found in public/index.html');
}

for (const file of walkJsFiles(path.join(ROOT, 'src', 'client'))) {
  const src = readFileSync(file, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '');
  if (/\b(innerHTML|outerHTML|insertAdjacentHTML)\b|\bdocument\.write\b/.test(src)) {
    errors.push(`Forbidden dangerous DOM sink found in ${path.relative(ROOT, file)}`);
  }
  if (/\bstyle\s*[:=]/.test(src)) {
    errors.push(`Forbidden inline style property assignment found in ${path.relative(ROOT, file)}`);
  }
}

if (errors.length) {
  console.error('Build verification failed:\n' + errors.map((e) => ` - ${e}`).join('\n'));
  process.exit(1);
}

console.log(
  'Build verification passed: all syntax checks, brand assets, sample PDF, and DOM security invariants OK.'
);
