// The production build must never contain local-only samples, and the dev server serves them from samples-local/.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, createServer } from 'vite';

const viewerRoot = fileURLToPath(new URL('..', import.meta.url));
// A private cache so this test never re-optimises the deps of a dev server already running on this checkout.
const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'viewer-vite-cache-'));
const walk = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));

test('npm run build output never contains the goblin or samples-local', async () => {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'viewer-build-'));
  try {
    await build({ root: viewerRoot, cacheDir, logLevel: 'silent', build: { outDir, emptyOutDir: true } });
    const files = walk(outDir).map((f) => path.relative(outDir, f));
    assert.ok(files.some((f) => f.endsWith('SC-FacePlus.glb')), 'the committed CC0 samples are in the build');
    assert.deepEqual(files.filter((f) => /goblin|samples-local|samples[\\/]local/i.test(f)), []);
  } finally {
    fs.rmSync(outDir, { recursive: true, force: true });
  }
});

test('the dev server serves samples-local/ at samples/local/', async () => {
  const dir = path.join(viewerRoot, 'samples-local');
  const probe = path.join(dir, 'dev-server-probe.glb');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(probe, 'glTF-probe');
  const server = await createServer({ root: viewerRoot, cacheDir, logLevel: 'silent', optimizeDeps: { noDiscovery: true, include: [] }, server: { port: 0, host: '127.0.0.1' } });
  try {
    await server.listen();
    const base = server.resolvedUrls!.local[0];
    const ok = await fetch(new URL('samples/local/dev-server-probe.glb', base));
    assert.equal(ok.status, 200); assert.equal(await ok.text(), 'glTF-probe');
    assert.equal((await fetch(`${base}samples/local/..%2fpackage.json`, { method: 'HEAD' })).status, 404);
    const missing = await fetch(new URL('samples/local/absent.glb', base), { method: 'HEAD' });
    assert.equal(missing.status, 404);
  } finally {
    await server.close();
    fs.rmSync(probe, { force: true });
    fs.rmSync(cacheDir, { recursive: true, force: true });
  }
});
