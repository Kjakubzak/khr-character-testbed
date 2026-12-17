// Sample catalogue, committed CC0 set and the sample load path. Large samples are never downloaded here.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer, type ViteDevServer } from 'vite';
import catalog from '../src/samples/catalog.json' with { type: 'json' };
import tokens from '../src/khr-character/debug/tokens.json' with { type: 'json' };
import {
  creditLines, featureChips, remoteNote, fileCredits, findSampleByHash, formatBytes, groupSamples, listSamples, motionCreditForClip,
  validateCatalog, type SampleEntry,
} from '../src/samples/catalog.ts';
import { createExclusiveQueue, createLoadSequencer, isAbortError, loadSampleBytes, sampleSources, verifySampleBytes } from '../src/samples/loadSample.ts';
import { parseViewerParams } from '../src/viewerParams.ts';
import { conformanceEntries } from '../src/samples/conformance.ts';
import { parseGltfJson } from '../src/khr-character/debug/semantics/gltfJson.ts';
import { sampleFeatures, summarizeFile } from '../src/khr-character/debug/semantics/fileSummary.ts';
import { planSampleSource, sampleDestination } from '../scripts/fetch-samples.mjs';

const viewerRoot = fileURLToPath(new URL('..', import.meta.url));
const cc0Dir = path.join(viewerRoot, 'public/samples/cc0');
const goldenDir = path.join(viewerRoot, 'tests/fixtures/semantics');
const source = JSON.parse(fs.readFileSync(path.join(cc0Dir, 'SOURCE.json'), 'utf8'));
const entries = catalog as SampleEntry[];
const byId = new Map(entries.map((entry) => [entry.id, entry]));
const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const golden = (name: string) => JSON.parse(fs.readFileSync(path.join(goldenDir, `${name}.semantics.json`), 'utf8'));
const committed = entries.filter((entry) => entry.availability === 'committed');
const readCommitted = (entry: SampleEntry) => new Uint8Array(fs.readFileSync(path.join(viewerRoot, 'public', entry.url!)));

const PUBCHAR_CREDIT = 'Android character by Squarebit Studios, CC BY-SA 4.0, modified';
const PIN = 'https://media.githubusercontent.com/media/Kjakubzak/khr_character_testbed/44a72f833596afb61b5441528af7215f01f5c2e5/Assets/SampleAssets/Characters';

test('catalogue validates and every entry carries a licence and a credit', () => {
  assert.deepEqual(validateCatalog(entries), []);
  for (const entry of entries) {
    assert.ok(entry.spdx.length > 0, entry.id);
    assert.ok(entry.credit.length > 0, entry.id);
  }
  assert.deepEqual(validateCatalog([{ ...entries[0], credit: '' }]), [`${entries[0].id}: credit is required`]);
  assert.deepEqual(validateCatalog([entries[0], entries[0]]), [`${entries[0].id}: duplicate id`]);
});

test('catalogue lists the plan sample set with the decided hosting', () => {
  assert.deepEqual(entries.map((entry) => entry.id), ['hero', 'pubchar', 'pubchar_arkit', 'goblin', 'proxy', 'SC-FacePlus',
    'SC-Face', 'SC-ExprEdge', 'SC-SharedTargets', 'SC-Partial', 'SC-Body', 'SC-LookAt', 'VH-Node', 'VH-Primitive',
    'VH-ViewContext', 'VH-Ancestors']);
  const pubchar = byId.get('pubchar')!, arkit = byId.get('pubchar_arkit')!, goblin = byId.get('goblin')!;
  assert.equal(pubchar.credit, PUBCHAR_CREDIT); assert.equal(arkit.credit, PUBCHAR_CREDIT);
  assert.equal(pubchar.remoteUrl, `${PIN}/pubchar/pubchar.glb`); assert.equal(pubchar.bytes, 34_115_404);
  assert.equal(pubchar.sha256, '32c1485004f16f149e7c3529ff5c58be53fecdb96aee588f7db7f8cbf6484172');
  assert.equal(arkit.remoteUrl, `${PIN}/pubchar_arkit/pubchar_arkit.glb`); assert.equal(arkit.bytes, 22_929_580);
  assert.equal(arkit.sha256, 'bceefa5e52c698ad216b0ac6bb87e39ad8139bd9064aa0bfa3d8474eb667cb8d');
  assert.equal(goblin.credit, 'Goblin character by Meta, CC BY-SA 4.0, modified');
  assert.equal(goblin.remoteUrl, undefined); assert.equal(goblin.availability, 'local-only'); assert.equal(goblin.hidden, true);
  assert.equal(goblin.url, 'samples/local/goblin.glb');
  assert.equal(remoteNote(pubchar), 'downloads 34.1 MB from the testbed\'s Git LFS');
  assert.equal(remoteNote(byId.get('proxy')!), null); assert.equal(remoteNote(goblin), null);
  assert.equal(byId.get('hero')!.availability, 'bundled');
});

test('goblin is listed only with ?samples=all', () => {
  assert.ok(!listSamples(entries, { all: false }).some((entry) => entry.id === 'goblin'));
  assert.ok(listSamples(entries, { all: true }).some((entry) => entry.id === 'goblin'));
  const groups = groupSamples(listSamples(entries, { all: false }));
  assert.deepEqual(groups.map((group) => group.group), ['Characters', 'CC0 characters', 'Synthetic (CC0)', 'Visibility (CC0)']);
  assert.deepEqual(groups[0].entries.map((entry) => entry.id), ['hero', 'pubchar', 'pubchar_arkit']);
});

test('committed CC0 files match SOURCE.json and the catalogue byte for byte', () => {
  assert.equal(source.commit, 'e6686fc16ad47e9c40848c9af91e52147904ee47');
  assert.equal(source.files['proxy.glb'].license, 'CC0-1.0 AND CC-BY-4.0');
  assert.match(source.files['proxy.glb'].licenseNote, /Neutral_ID.*100STYLE/);
  const onDisk = fs.readdirSync(cc0Dir).filter((name) => name.endsWith('.glb')).sort();
  assert.deepEqual(Object.keys(source.files).sort(), onDisk);
  assert.deepEqual(committed.map((entry) => entry.file).sort(), onDisk);
  for (const entry of committed) {
    const bytes = readCommitted(entry);
    assert.equal(entry.url, `samples/cc0/${entry.file}`);
    assert.equal(bytes.length, entry.bytes, entry.id);
    assert.equal(sha256(bytes), entry.sha256, entry.id);
    assert.equal(source.files[entry.file].sha256, entry.sha256, entry.id);
    assert.equal(source.files[entry.file].path, entry.source.path, entry.id);
    assert.equal(entry.spdx, source.files[entry.file].license, entry.id);
    if (entry.id !== 'proxy') assert.equal(entry.spdx, 'CC0-1.0', entry.id);
  }
});

test('motion credits name clips that exist and use the token lines verbatim', () => {
  const clipNames: Record<string, string[]> = {
    pubchar: golden('pubchar').animations.otherNames,
    pubchar_arkit: golden('pubchar_arkit').animations.otherNames,
    proxy: golden('proxy').animations.otherNames,
  };
  assert.deepEqual(byId.get('pubchar')!.motionCredits.map((m) => m.clips.length), [6, 3]);
  assert.deepEqual(byId.get('pubchar_arkit')!.motionCredits.map((m) => m.clips.length), [6, 3]);
  assert.deepEqual(byId.get('proxy')!.motionCredits, [{ clips: ['Neutral_ID'], credit: tokens.motionCredits.Neutral_ }]);
  for (const entry of entries) {
    for (const credit of entry.motionCredits) {
      for (const clip of credit.clips) {
        assert.equal(credit.credit, motionCreditForClip(clip), `${entry.id} ${clip}`);
        if (clipNames[entry.id]) assert.ok(clipNames[entry.id].includes(clip), `${entry.id} has no clip ${clip}`);
      }
    }
  }
  assert.equal(motionCreditForClip('CMU_143_06'), tokens.motionCredits.CMU_);
  assert.equal(motionCreditForClip('dance'), null);
});

test('catalogue feature chips equal what the files declare', () => {
  for (const entry of committed) assert.deepEqual(entry.features, sampleFeatures(summarizeFile(parseGltfJson(readCommitted(entry)))), entry.id);
  for (const id of ['pubchar', 'pubchar_arkit']) assert.deepEqual(byId.get(id)!.features, sampleFeatures(golden(id)), id);
  assert.deepEqual(featureChips(byId.get('pubchar')!.features), ['expression 188', 'mapping vrm1_expressions',
    'skeleton vrm1_humanoid', 'ref pose ×2', 'camera ×3', 'look-at ×1']);
});

test('summarizeFile reproduces the reference goldens for the committed files', () => {
  const ignored = ['tool', 'file', 'derived', 'policy', 'events'];
  const strip = (summary: Record<string, unknown>) => Object.fromEntries(Object.entries(summary).filter(([key]) => !ignored.includes(key)));
  for (const [id, name] of [['proxy', 'proxy'], ['SC-FacePlus', 'SC-FacePlus'], ['SC-Body', 'SC-Body'], ['VH-Primitive', 'VH-Primitive']]) {
    const summary = summarizeFile(parseGltfJson(readCommitted(byId.get(id)!)), { name: `${name}.glb` });
    assert.deepEqual(strip(summary), strip(golden(name)), id);
    assert.equal(summary.tool, 'three.js'); assert.equal(summary.file.name, `${name}.glb`);
  }
});

test('credit lines: primary credit always, motion lines only while a matching clip plays', () => {
  const pubchar = byId.get('pubchar')!;
  assert.deepEqual(creditLines(pubchar, []), { primary: PUBCHAR_CREDIT, motion: [] });
  assert.deepEqual(creditLines(pubchar, ['CMU_02_01']), { primary: PUBCHAR_CREDIT, motion: [tokens.motionCredits.CMU_] });
  assert.deepEqual(creditLines(pubchar, ['dance']), { primary: PUBCHAR_CREDIT, motion: [] });
  assert.deepEqual(creditLines(null, []), { primary: null, motion: [] });
  // An unknown file gets no dataset credit from a clip-name prefix alone.
  assert.deepEqual(creditLines(null, ['CMU_02_01']), { primary: null, motion: [], hint: 'provenance unknown; clip names suggest CMU/100STYLE motion' });
  assert.deepEqual(creditLines(byId.get('SC-Face')!, ['Neutral_X']).motion, []);
  assert.deepEqual(fileCredits(pubchar), [PUBCHAR_CREDIT, tokens.motionCredits.CMU_, tokens.motionCredits.Neutral_]);
});

test('a dropped file whose hash matches a catalogue entry gets its credit', () => {
  assert.equal(findSampleByHash(entries, byId.get('SC-FacePlus')!.sha256)?.id, 'SC-FacePlus');
  assert.equal(findSampleByHash(entries, '32C1485004F16F149E7C3529FF5C58BE53FECDB96AEE588F7DB7F8CBF6484172')?.id, 'pubchar');
  assert.equal(findSampleByHash(entries, '0'.repeat(64)), undefined);
});

test('formatBytes and URL parameters', () => {
  assert.equal(formatBytes(34_115_404), '34.1 MB'); assert.equal(formatBytes(41_312), '41 KB'); assert.equal(formatBytes(492), '492 B');
  assert.deepEqual(parseViewerParams('?sample=pubchar'), { sample: 'pubchar', samplesAll: false, debug: { enabled: false, topics: [] } });
  assert.deepEqual(parseViewerParams('?samples=all&sample=goblin'), { sample: 'goblin', samplesAll: true, debug: { enabled: false, topics: [] } });
  assert.deepEqual(parseViewerParams(''), { sample: null, samplesAll: false, debug: { enabled: false, topics: [] } });
});

test('load order: same-origin large file first, then the pinned URL; committed files only same-origin', () => {
  assert.deepEqual(sampleSources(byId.get('pubchar')!), [
    { url: 'samples/large/pubchar.glb', origin: 'same-origin' }, { url: `${PIN}/pubchar/pubchar.glb`, origin: 'remote' }]);
  assert.deepEqual(sampleSources(byId.get('goblin')!), [{ url: 'samples/local/goblin.glb', origin: 'same-origin' }]);
  assert.deepEqual(sampleSources(byId.get('SC-Face')!), [{ url: 'samples/cc0/SC-Face.glb', origin: 'same-origin' }]);
  assert.deepEqual(sampleSources(byId.get('hero')!, { bundledUrl: '/assets/hero.glb' }), [{ url: '/assets/hero.glb', origin: 'bundled' }]);
});

const fakeEntry = (bytes: Uint8Array): SampleEntry => ({ ...byId.get('pubchar')!, bytes: bytes.length, sha256: sha256(bytes) });
const response = (body: Uint8Array | string, type: string) => new Response(body, { headers: { 'content-type': type, 'content-length': String(typeof body === 'string' ? body.length : body.length) } });

test('a missing same-origin file (dev server HTML fallback) falls through to the pinned URL and is hash-checked', async () => {
  const bytes = new Uint8Array([0x67, 0x6c, 0x54, 0x46, 2, 0, 0, 0, 1, 2, 3, 4]);
  const entry = fakeEntry(bytes); const calls: string[] = []; const progress: number[] = [];
  const fetchImpl = (async (url: string, init?: RequestInit) => {
    calls.push(`${init?.method ?? 'GET'} ${url}`);
    return url.startsWith('samples/') ? response('<!doctype html>', 'text/html') : response(bytes, 'application/octet-stream');
  }) as typeof fetch;
  const result = await loadSampleBytes(entry, { fetchImpl, secure: true, onProgress: (loaded) => progress.push(loaded) });
  assert.deepEqual(calls, ['HEAD samples/large/pubchar.glb', `GET ${entry.remoteUrl}`]);
  assert.equal(result.origin, 'remote'); assert.equal(result.verification.status, 'verified');
  assert.deepEqual([...result.bytes], [...bytes]); assert.equal(progress.at(-1), bytes.length);
});

test('a fetched same-origin file is used when its size matches', async () => {
  const bytes = new Uint8Array(16).fill(7); const entry = fakeEntry(bytes);
  const fetchImpl = (async () => response(bytes, 'model/gltf-binary')) as typeof fetch;
  const result = await loadSampleBytes(entry, { fetchImpl, secure: true });
  assert.equal(result.origin, 'same-origin'); assert.equal(result.sourceUrl, 'samples/large/pubchar.glb');
});

test('a new sample load aborts the previous one and marks it stale', () => {
  const loads = createLoadSequencer();
  const first = loads.begin(), second = loads.begin();
  assert.equal(first.signal.aborted, true); assert.equal(first.isCurrent(), false);
  assert.equal(second.signal.aborted, false); assert.equal(second.isCurrent(), true);
});

test('an aborted download rejects with an AbortError (mocked slow fetch)', async () => {
  const bytes = new Uint8Array(16).fill(1); const entry = fakeEntry(bytes);
  const seen: Array<AbortSignal | undefined> = [];
  const fetchImpl = ((_url: string, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
    seen.push(init?.signal ?? undefined);
    const abort = () => reject(new DOMException('The operation was aborted.', 'AbortError'));
    if (init?.signal?.aborted) abort(); else init?.signal?.addEventListener('abort', abort);
  })) as typeof fetch;
  const controller = new AbortController();
  const pending = loadSampleBytes(entry, { fetchImpl, secure: true, signal: controller.signal });
  setTimeout(() => controller.abort(), 20);
  await assert.rejects(pending, (error) => isAbortError(error));
  assert.ok(seen.length >= 1 && seen.every((signal) => signal === controller.signal));
  assert.equal(isAbortError(new Error('HTTP 404')), false);
});

test('hash verification: verified, mismatch refused, insecure context checks size only', async () => {
  const bytes = new Uint8Array([1, 2, 3]);
  assert.equal((await verifySampleBytes(bytes, { bytes: 3, sha256: sha256(bytes) }, { secure: true })).status, 'verified');
  assert.equal((await verifySampleBytes(bytes, { bytes: 3, sha256: '0'.repeat(64) }, { secure: true })).status, 'mismatch');
  assert.equal((await verifySampleBytes(bytes, { bytes: 4, sha256: sha256(bytes) }, { secure: false })).status, 'mismatch');
  const insecure = await verifySampleBytes(bytes, { bytes: 3, sha256: '0'.repeat(64) }, { secure: false });
  assert.equal(insecure.status, 'size-checked'); assert.equal(insecure.detail, 'size checked, hash unverified');
  const entry = fakeEntry(bytes);
  const fetchImpl = (async () => response(new Uint8Array([9, 9, 9]), 'application/octet-stream')) as typeof fetch;
  await assert.rejects(loadSampleBytes(entry, { fetchImpl, secure: true }), /SHA-256 mismatch/);
});

test('fetch-samples copies from KHR_TESTBED_DIR, else downloads the pinned URL; goblin is local only', () => {
  const pubchar = byId.get('pubchar')!, goblin = byId.get('goblin')!;
  assert.deepEqual(planSampleSource(pubchar, { KHR_TESTBED_DIR: '/tb' }), { kind: 'copy', from: path.join('/tb', pubchar.source.path) });
  assert.deepEqual(planSampleSource(pubchar, {}), { kind: 'download', from: pubchar.remoteUrl });
  assert.deepEqual(planSampleSource(goblin, {}), { kind: 'skip', reason: 'local only: set KHR_TESTBED_DIR' });
  // Local-only files stay outside public/, so a build can never ship them.
  assert.equal(sampleDestination(goblin, '/v'), path.join('/v', 'samples-local', 'goblin.glb'));
  assert.equal(sampleDestination(pubchar, '/v'), path.join('/v', 'public', 'samples', 'large', 'pubchar.glb'));
  assert.equal(planSampleSource(byId.get('proxy')!, {}).kind, 'skip');
});

// --- Every committed sample loads through the viewer's real loadGLTF -----------------------------------
(globalThis as any).ProgressEvent ??= class ProgressEvent extends Event {
  constructor(type: string, options: object = {}) { super(type); Object.assign(this, options); }
};
(globalThis as any).self ??= globalThis;
(globalThis as any).createImageBitmap ??= async () => ({ width: 1, height: 1, close() {} });
const blobs = new Map<string, Blob>();
let blobCount = 0;
URL.createObjectURL = (blob: Blob) => { const id = `blob:samples/${blobCount++}`; blobs.set(id, blob); return id; };
URL.revokeObjectURL = (id: string) => { blobs.delete(id); };
const realFetch = globalThis.fetch;
globalThis.fetch = ((input: any, init?: any) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const blob = blobs.get(url);
  return blob != null ? Promise.resolve(new Response(blob)) : realFetch(input, init);
}) as typeof fetch;

let server: ViteDevServer;
let loadGLTF: (url: string) => Promise<any>;
before(async () => {
  server = await createServer({ root: viewerRoot, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
  ({ loadGLTF } = await server.ssrLoadModule('/src/loadGLTF.ts'));
});
after(async () => { await server?.close(); });

for (const entry of committed) {
  test(`committed sample ${entry.id} loads through loadGLTF`, async () => {
    const url = URL.createObjectURL(new Blob([readCommitted(entry)]));
    const loaded = await loadGLTF(url);
    assert.ok(loaded.gltf.scene.isObject3D);
    assert.equal(loaded.expressionManager?.expressions.size ?? 0, entry.features.expressions);
    assert.equal(loaded.cameraHints?.length ?? 0, entry.features.cameraHints);
    URL.revokeObjectURL(url);
  });
}

test('opt-in: large samples in public/samples/large match the catalogue', { skip: !process.env.KHR_LARGE_SAMPLES && 'set KHR_LARGE_SAMPLES=1 after npm run fetch-samples' }, () => {
  for (const entry of entries.filter((e) => e.availability === 'fetched')) {
    const bytes = new Uint8Array(fs.readFileSync(path.join(viewerRoot, 'public', entry.url!)));
    assert.equal(sha256(bytes), entry.sha256, entry.id);
    const strip = ({ tool, file, derived, policy, ...rest }: Record<string, unknown>) => rest;
    const summary = summarizeFile(parseGltfJson(bytes), { name: entry.file });
    // The committed large-sample goldens omit skeleton node names (see tests/fixtures/semantics/SOURCE.json).
    for (const item of summary.skeletonMappings.items) for (const role of item.roles) role.nodeName = null;
    assert.deepEqual(strip({ ...summary }), strip(golden(entry.id)), entry.id);
  }
});

test('the viewer theme comes from the token panel block', async () => {
  const { panelCssVariables, lilGuiVariables } = await import('../src/ui/theme.ts');
  const vars = panelCssVariables(tokens.panel);
  assert.equal(vars['--khr-bg'], 'rgba(21, 23, 28, 0.92)');
  assert.equal(vars['--khr-surface'], tokens.panel.surface);
  assert.equal(vars['--khr-accent'], tokens.panel.accent);
  assert.equal(vars['--khr-radius'], '8px');
  assert.equal(vars['--khr-font-size'], '13px');
  const gui = lilGuiVariables(tokens.panel);
  assert.equal(gui['--background-color'], tokens.panel.surface);
  assert.equal(gui['--focus-color'], tokens.panel.accent);
  assert.equal(gui['--widget-height'], '22px');
});

test('the 12 valid conformance fixtures join the picker; invalid/ stays out', () => {
  const root = path.join(viewerRoot, 'tests/fixtures/conformance');
  const conformanceSource = JSON.parse(fs.readFileSync(path.join(root, 'SOURCE.json'), 'utf8'));
  // The same keys import.meta.glob('../../tests/fixtures/conformance/**/*.gltf') yields from src/samples/.
  const glob: Record<string, string> = {};
  for (const dir of fs.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory())) {
    for (const name of fs.readdirSync(path.join(root, dir.name)).filter((n) => n.endsWith('.gltf'))) glob[`../../tests/fixtures/conformance/${dir.name}/${name}`] = `/assets/${name}`;
  }
  assert.ok(Object.keys(glob).some((k) => k.includes('/invalid/')));
  const fixtures = conformanceEntries(glob, conformanceSource);
  assert.equal(fixtures.length, 12);
  assert.deepEqual(validateCatalog(fixtures), []);
  assert.ok(fixtures.every((e) => e.group === 'Conformance (CC0)' && e.credit === 'Conformance fixture (CC0)' && e.spdx === 'CC0-1.0' && e.availability === 'fixture'));
  const cam = fixtures.find((e) => e.id === 'conformance/CAM-Default')!;
  assert.equal(cam.url, '/assets/CAM-Default.gltf');
  assert.equal(cam.sha256, conformanceSource.files['CAM-Default/CAM-Default.gltf']);
  assert.equal(cam.source.commit, conformanceSource.commit);
  assert.equal(cam.bytes, null);
  assert.deepEqual(groupSamples([...entries, ...fixtures]).map((g) => g.group).at(-1), 'Conformance (CC0)');
});

test('a fixture with no recorded size is checked by SHA-256 only', async () => {
  const bytes = new Uint8Array([5, 6, 7]);
  assert.equal((await verifySampleBytes(bytes, { bytes: null, sha256: sha256(bytes) }, { secure: true })).status, 'verified');
  assert.equal((await verifySampleBytes(bytes, { bytes: null, sha256: '0'.repeat(64) }, { secure: true })).status, 'mismatch');
  assert.equal(formatBytes(null), '');
});

test('the exclusive queue never overlaps two tasks and skips one that went stale while waiting', async () => {
  const queue = createExclusiveQueue();
  const log: string[] = [];
  const task = (name: string, ms: number) => async () => { log.push(`start ${name}`); await new Promise((r) => setTimeout(r, ms)); log.push(`end ${name}`); return name; };
  let bCurrent = true;
  const a = queue.run(task('a', 30), () => true);
  const b = queue.run(task('b', 5), () => bCurrent);
  const c = queue.run(task('c', 5), () => true);
  bCurrent = false;
  assert.deepEqual(await Promise.all([a, b, c]), ['a', 'stale', 'c']);
  assert.deepEqual(log, ['start a', 'end a', 'start c', 'end c']);
  await assert.rejects(queue.run(async () => { throw new Error('boom'); }, () => true), /boom/);
  assert.equal(await queue.run(async () => 'after', () => true), 'after');
});
