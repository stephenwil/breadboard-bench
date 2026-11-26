import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSite } from '../scripts/build-site.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('build-site assembles the standalone bench from the viewer and model', () => {
  const out = buildSite(fs.mkdtempSync(path.join(os.tmpdir(), 'bb-site-')));
  try {
    for (const f of ['index.html', 'bench/index.html', 'bench/lib/model.js', 'bench/lib/cart.js', '.nojekyll']) {
      assert.ok(fs.existsSync(path.join(out, f)), `${f} is missing`);
    }
    assert.equal(fs.readFileSync(path.join(out, 'bench/index.html'), 'utf8'), fs.readFileSync(path.join(ROOT, 'public/index.html'), 'utf8'));
    assert.equal(fs.readFileSync(path.join(out, 'bench/lib/model.js'), 'utf8'), fs.readFileSync(path.join(ROOT, 'src/model.js'), 'utf8'));
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});
