#!/usr/bin/env node
/**
 * Assembles the GitHub Pages site in _site/ from files that live once in this repo:
 *
 *   site/**                   -> _site/**             (the project page)
 *   public/index.html         -> _site/bench/index.html (the viewer; with no server behind it, it runs standalone)
 *   src/model.js, src/cart.js -> _site/bench/lib/       (the model and cart codec the viewer imports)
 *
 * The bench is what the separate breadboard-showcase gallery links to, with ?catalog=<its carts.json>&cart=<a design>.
 *
 * Usage:
 *   node scripts/build-site.mjs            build into _site/
 *   node scripts/build-site.mjs --serve    build, then serve _site/ on 0.0.0.0:8765 (PORT overrides)
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function buildSite(out = path.join(ROOT, '_site')) {
  fs.rmSync(out, { recursive: true, force: true });
  fs.cpSync(path.join(ROOT, 'site'), out, { recursive: true });
  const bench = path.join(out, 'bench');
  fs.mkdirSync(path.join(bench, 'lib'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'public/index.html'), path.join(bench, 'index.html'));
  for (const f of ['model.js', 'cart.js']) fs.copyFileSync(path.join(ROOT, 'src', f), path.join(bench, 'lib', f));
  fs.writeFileSync(path.join(out, '.nojekyll'), '');
  return out;
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.css': 'text/css' };

// Serves static folders by URL prefix, e.g. { '/breadboard-bench/': '_site' }, so a local preview can copy the
// github.io layout. The breadboard-showcase repo uses this to serve its gallery next to the bench.
export function serve(mounts, port, host = '0.0.0.0') {
  const entries = Object.entries(mounts).sort((a, b) => b[0].length - a[0].length);
  return http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const hit = entries.find(([prefix]) => p.startsWith(prefix) || `${p}/` === prefix);
    if (!hit) { res.writeHead(404); return res.end('Not found'); }
    if (`${p}/` === hit[0]) { res.writeHead(301, { location: hit[0] }); return res.end(); }
    const dir = path.resolve(hit[1]);
    p = p.slice(hit[0].length);
    if (p === '' || p.endsWith('/')) p += 'index.html';
    const file = path.join(dir, path.normalize(`/${p}`));
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) { res.writeHead(301, { location: `${req.url.split('?')[0]}/` }); return res.end(); }
    if (!file.startsWith(dir + path.sep) || !fs.existsSync(file)) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  }).listen(port, host, () => console.error(`Serving on http://${host}:${port}/: ${entries.map(([k, v]) => `${k} -> ${v}`).join(', ')}`));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = buildSite();
  console.error(`Built ${path.relative(ROOT, out)}/`);
  if (process.argv.includes('--serve')) serve({ '/': out }, Number(process.env.PORT) || 8765);
}
