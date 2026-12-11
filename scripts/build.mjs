import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const STANDALONE = process.env.STANDALONE === '1';

const RUNTIME_ENTRIES = [
  'index.html',
  'style.css',
  'tokens.css',
  'themes.js',
  'theme-boot.js',
  'theme-paths.js',
  'favicon.svg',
  'favicon-32.png',
  'apple-touch-icon.png',
  'logo.svg',
  'src',
  'audio',
  'vendor',
];

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });

for (const entry of RUNTIME_ENTRIES) {
  const srcPath = path.join(ROOT, entry);
  if (!fs.existsSync(srcPath)) continue;
  const destPath = path.join(DIST, entry);
  fs.cpSync(srcPath, destPath, { recursive: true });
}

if (STANDALONE) {
  const indexPath = path.join(DIST, 'index.html');
  let html = fs.readFileSync(indexPath, 'utf8');
  html = html.replace(
    /[ \t]*<!--\s*cognotik:game-bar:start[\s\S]*?cognotik:game-bar:end\s*-->\r?\n?/gi,
    ''
  );
  html = html.replace(
    /[ \t]*<script\s+[^>]*src=["']\/js\/multiplayer\.js["'][^>]*><\/script>\r?\n?/gi,
    ''
  );
  fs.writeFileSync(indexPath, html, 'utf8');
}

fs.writeFileSync(path.join(DIST, '.nojekyll'), '');
console.log(`Built ${STANDALONE ? 'standalone ' : ''}bundle in dist/`);
