// The reusable KHR_character debug module (src/khr-character/debug/): pure parts, independence, viewer host glue.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEBUG_TOKENS_VERSION, LOADER_MESSAGE_RULES, SPEC_REVISION, animationPartition, badgeText, captureConsole, classifyLoadMessage, fileChecks,
  largestMorphTargetCount, legendItems, libraryPolicyRows, summarizeFile, SUBJECT_DASHES, dashedSegments, VIOLATION_BADGE,
} from '../src/khr-character/debug/index.ts';
import { debugKeyAction, deviceFacts, viewerPolicyRows, viewerMessageRules } from '../src/viewerDebug.ts';
import { parseViewerParams } from '../src/viewerParams.ts';

const viewerRoot = fileURLToPath(new URL('..', import.meta.url));
const moduleRoot = path.join(viewerRoot, 'src/khr-character/debug');
const readJson = (relative: string) => JSON.parse(fs.readFileSync(path.join(viewerRoot, relative), 'utf8'));
const invalid = (name: string) => readJson(`tests/fixtures/conformance/invalid/${name}.gltf`);

test('vendored tokens and schema carry their version strings', () => {
  assert.equal(DEBUG_TOKENS_VERSION, 'khr-debug-tokens/1');
  assert.equal(SPEC_REVISION, 'd854c22f');
  assert.equal(readJson('src/khr-character/debug/khr-character-semantics-1.schema.json').$id, 'khr-character-semantics/1');
});

test('legend: one chip per class, the class shape, three.js wording', () => {
  assert.deepEqual(legendItems('three.js').map((item) => [item.cls, item.badge, item.shape, item.legend]), [
    ['file', 'FILE', 'circle', 'In the file'],
    ['specCalc', 'SPEC-CALC', 'dashed-circle', 'Spec formula (inputs: ...)'],
    ['derived', 'THREE.JS', 'square', 'Made by three.js'],
    ['policy', 'POLICY', 'triangle', 'Chosen by this viewer'],
    ['violation', '✖ SPEC', 'octagon', 'Does not obey a spec MUST'],
    ['warning', '⚠ THREE.JS', 'outlined-square', 'three.js says ...'],
    ['absent', 'n/a', 'none', 'Not in the file, or ignored'],
    ['host', 'HOST-DEFINED', 'none', 'The host decides'],
  ]);
  assert.equal(badgeText('violation', 'three.js', 'KHR_CHARACTER_LEGACY_OBJECT (CH:39,62)'), '✖ SPEC KHR_CHARACTER_LEGACY_OBJECT (CH:39,62)');
  assert.equal(badgeText('derived', 'unity'), 'UNITY');
});

test('file checks map to cited spec lines (tested table)', () => {
  assert.deepEqual(fileChecks(invalid('character-legacy-object')).map((c) => [c.code, c.specRef]), [['KHR_CHARACTER_LEGACY_OBJECT', 'CH:39,62']]);
  assert.deepEqual(fileChecks(invalid('camera-hint-required')).map((c) => [c.code, c.specRef, c.pointer]),
    [['PROHIBITED_EXTENSION_REQUIRED', 'CAM:31', '/extensionsRequired']]);
  assert.deepEqual(fileChecks(invalid('node-hint-required')).map((c) => c.specRef), ['NVH:34']);
  assert.deepEqual(fileChecks(invalid('primitive-hint-required')).map((c) => c.specRef), ['PVH:32']);
  const self = fileChecks(invalid('camera-target-self'));
  assert.equal(self.length, 1);
  assert.equal(self[0].code, 'KHR_NODE_CAMERA_HINT_SELF_REFERENCE'); assert.equal(self[0].specRef, 'CAM:68');
  assert.equal(self[0].consequence, 'no subject point');
  assert.deepEqual(fileChecks(readJson('tests/fixtures/conformance/CAM-Default/CAM-Default.gltf')), []);
});

test('file inspector partition for pubchar is 188 / 2 / 11 (from the golden)', () => {
  const golden = readJson('tests/fixtures/semantics/pubchar.semantics.json');
  const partition = animationPartition(golden);
  assert.deepEqual([partition.expression.length, partition.referencePose.length, partition.other.length], [188, 2, 11]);
  assert.equal(partition.total, 201);
  assert.deepEqual(partition.other.map((row) => row.name), ['face_expression', 'dance', 'CMU_02_01', 'CMU_02_03', 'CMU_143_06',
    'CMU_143_18', 'CMU_143_25', 'CMU_143_29', 'Neutral_FR', 'Neutral_FW', 'Neutral_ID']);
  assert.deepEqual(partition.referencePose.map((row) => [row.index, row.name]), [[199, 't_pose'], [200, 'a_pose']]);
  const arkit = animationPartition(readJson('tests/fixtures/semantics/pubchar_arkit.semantics.json'));
  assert.deepEqual([arkit.expression.length, arkit.referencePose.length, arkit.other.length], [56, 2, 9]);
});

test('display names: camera label > node.name > role; node hint label > node.name > roles; primitive label > roles', () => {
  const json = { extensionsUsed: ['KHR_node_camera_hint', 'KHR_node_visibility_hint', 'KHR_mesh_primitive_visibility_hint'], nodes: [
    { name: 'n0', extensions: { KHR_node_camera_hint: { role: 'portrait', label: 'Close-up' }, KHR_node_visibility_hint: { roles: ['first_person'], label: 'Head' } } },
    { name: 'n1', extensions: { KHR_node_camera_hint: { role: 'portrait' }, KHR_node_visibility_hint: { roles: ['first_person'] } } },
    { extensions: { KHR_node_camera_hint: { role: 'portrait' }, KHR_node_visibility_hint: { roles: ['a', 'b'] } } },
  ], meshes: [{ primitives: [{ extensions: { KHR_mesh_primitive_visibility_hint: { roles: ['third_person'], label: 'Hair' } } },
    { extensions: { KHR_mesh_primitive_visibility_hint: { roles: ['third_person', 'x'] } } }] }] };
  const summary = summarizeFile(json);
  assert.deepEqual(summary.cameraHints.items.map((h) => h.displayName), ['Close-up', 'n1', 'portrait']);
  assert.deepEqual(summary.nodeVisibilityHints.items.map((h) => h.displayName), ['Head', 'n1', 'a,b']);
  assert.deepEqual(summary.primitiveVisibilityHints.items.map((h) => h.displayName), ['Hair', 'third_person,x']);
});

test('load messages: loader rows are THREE.JS warnings, host rules re-tag viewer choices as POLICY', () => {
  const legacy = classifyLoadMessage({ level: 'warn', text: 'KHR_node_visibility_hint on node #112: "roles" must be a nonempty array of nonempty strings (found a single "role"; expected "roles"). Ignoring this hint.' });
  assert.equal(legacy.cls, 'warning'); assert.equal(legacy.specRef, 'NVH:40');
  const unsupported = classifyLoadMessage({ level: 'warn', text: 'Expression 3 channel 1: unsupported target extension; preserving metadata without a response.' });
  assert.equal(unsupported.cls, 'warning'); assert.equal(unsupported.summary, 'metadata kept, no response');
  const skip = { level: 'warn' as const, text: 'Bone "leftEye" must not be included in the "vrmHumanoid" mapping to avoid conflicts with the expression system. Skipping this bone.' };
  assert.equal(classifyLoadMessage(skip).cls, 'warning');
  const retagged = classifyLoadMessage(skip, viewerMessageRules);
  assert.equal(retagged.cls, 'policy'); assert.equal(retagged.specRef, 'SK:68');
  assert.equal(classifyLoadMessage({ level: 'error', text: 'something else' }).cls, 'warning');
});

test('message rules name the file that prints each message, by text rather than line number', () => {
  for (const rule of [...LOADER_MESSAGE_RULES, ...viewerMessageRules]) {
    assert.ok(rule.source != null, `${rule.summary}: no source`);
    assert.ok(!path.isAbsolute(rule.source.file));
    const source = fs.readFileSync(path.join(viewerRoot, 'src', rule.source.file), 'utf8');
    assert.ok(source.includes(rule.source.keyword), `${rule.summary}: ${rule.source.file} no longer contains ${rule.source.keyword}`);
  }
  const legacy = classifyLoadMessage({ level: 'warn', text: 'X: "roles" must be a nonempty array of nonempty strings (found a single "role"; expected "roles"). Ignoring this hint.' });
  assert.equal(legacy.source?.file, 'khr-character/visibility-hint/parseVisibilityHintRoles.ts');
  assert.equal(classifyLoadMessage({ level: 'warn', text: 'something else' }).source, undefined);
});

test('captureConsole collects warnings during an async load and restores the console', async () => {
  const original = console.warn;
  const captured = await captureConsole(async () => { console.warn('a', 1); await Promise.resolve(); console.error('b'); throw new Error('refused'); });
  assert.equal(console.warn, original);
  assert.deepEqual(captured.messages, [{ level: 'warn', text: 'a 1' }, { level: 'error', text: 'b' }]);
  assert.equal((captured.error as Error).message, 'refused');
  assert.equal((await captureConsole(async () => 5)).result, 5);
});

test('captureConsole is safe when two loads overlap and the first finishes first', async () => {
  const original = { warn: console.warn, error: console.error };
  const quiet = () => {};
  console.warn = quiet; console.error = quiet;
  try {
    let releaseA!: () => void, releaseB!: () => void;
    const a = captureConsole(async () => { console.warn('a1'); await new Promise<void>((r) => { releaseA = r; }); });
    const b = captureConsole(async () => { console.warn('b1'); await new Promise<void>((r) => { releaseB = r; }); console.warn('b2'); });
    releaseA();
    const ra = await a;
    await new Promise((r) => setTimeout(r, 0));
    releaseB();
    const rb = await b;
    // Node may print its own warnings meanwhile; only the test's lines matter here.
    const ours = (r: typeof ra) => r.messages.map((m) => m.text).filter((t) => /^[ab]\d$/.test(t));
    assert.deepEqual(ours(ra), ['a1', 'b1']);
    assert.deepEqual(ours(rb), ['b1', 'b2']);
    assert.equal(console.warn, quiet); assert.equal(console.error, quiet);
  } finally {
    console.warn = original.warn; console.error = original.error;
  }
});

test('largest morph target count per mesh (a three.js limit is checked against it)', () => {
  assert.equal(largestMorphTargetCount({ meshes: [{ primitives: [{ targets: [{}, {}] }] }, { primitives: [{ targets: [{}, {}, {}] }] }] }), 3);
  assert.equal(largestMorphTargetCount({}), 0);
});

test('policy rows: every code reference still points at its keyword', () => {
  const rows = [...libraryPolicyRows(), ...viewerPolicyRows({ fov: 30, near: 0.1, far: 20 })];
  assert.ok(rows.length >= 12);
  for (const row of rows) {
    const source = fs.readFileSync(path.join(viewerRoot, 'src', row.ref.file), 'utf8');
    assert.ok(source.includes(row.ref.keyword), `${row.setting}: ${row.ref.file} no longer contains ${row.ref.keyword}`);
    assert.ok(!path.isAbsolute(row.ref.file));
  }
  assert.ok(rows.some((row) => row.setting === 'Scale composition' && row.value.includes('follows the SHOULD in JT:98 / TT:111')));
  assert.equal(viewerPolicyRows({ fov: 45, near: 0.1, far: 20 })[0].value.startsWith('fov 45°'), true);
  // Role logic is NVH:47 (the application decides) and NVH:49 (no logic: every standard role applies).
  assert.equal(rows.find((row) => row.setting === 'Visibility role logic')!.specRef, 'NVH:47,49');
});

test('URL ?debug= and the D / Shift+H keys', () => {
  assert.deepEqual(parseViewerParams('?debug=1').debug, { enabled: true, topics: [] });
  assert.deepEqual(parseViewerParams('?debug=expressions,cameras').debug, { enabled: true, topics: ['expressions', 'cameras'] });
  assert.deepEqual(parseViewerParams('?debug=expr,cam,diag').debug, { enabled: true, topics: ['expressions', 'cameras', 'diagnostics'] });
  assert.deepEqual(parseViewerParams('?debug=0').debug, { enabled: false, topics: [] });
  const key = (k: string, extra: Partial<KeyboardEvent> = {}) => ({ key: k, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, ...extra });
  assert.equal(debugKeyAction(key('d'), null), 'toggle');
  assert.equal(debugKeyAction(key('D', { shiftKey: true }), null), 'toggle');
  assert.equal(debugKeyAction(key('d', { ctrlKey: true }), null), null);
  assert.equal(debugKeyAction(key('H', { shiftKey: true }), null), 'hide');
  assert.equal(debugKeyAction(key('h'), null), null);
  for (const tagName of ['INPUT', 'TEXTAREA', 'SELECT']) assert.equal(debugKeyAction(key('d'), { tagName, isContentEditable: false }), null);
  assert.equal(debugKeyAction(key('d'), { tagName: 'DIV', isContentEditable: true }), null);
  assert.equal(debugKeyAction(key('d'), { tagName: 'BUTTON', isContentEditable: false }), 'toggle');
});

/** Every module specifier in a source text: static imports and re-exports, side-effect imports, dynamic import(). */
const importSpecifiers = (source: string): string[] => [
  ...source.matchAll(/(?:import|export)\s[^'";]*?from\s*['"]([^'"]+)['"]/g),
  ...source.matchAll(/import\s*['"]([^'"]+)['"]/g),
  ...source.matchAll(/import\s*\(\s*['"`]([^'"`]+)['"`]\s*\)/g),
].map((m) => m[1]);

test('the import scanner sees static, side-effect and dynamic imports', () => {
  assert.deepEqual(importSpecifiers("import a from 'x';\nexport { b } from \"y\";\nimport 'z';\nconst m = await import('w');").sort(), ['w', 'x', 'y', 'z']);
  assert.ok(/import\s*\(\s*[^'"`\s]/.test('import(name)'), 'a computed import() is caught separately');
});

test('the debug module imports nothing from the viewer', () => {
  const files: string[] = [];
  const walk = (dir: string) => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); if (e.isDirectory()) walk(p); else if (/\.ts$/.test(e.name)) files.push(p); } };
  walk(moduleRoot);
  const khrRoot = path.join(viewerRoot, 'src/khr-character');
  for (const file of files) {
    const source = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(source, /import\s*\(\s*[^'"`\s]/, `${path.relative(viewerRoot, file)} has a computed import()`);
    for (const spec of importSpecifiers(source)) {
      if (spec.startsWith('.')) {
        const resolved = path.resolve(path.dirname(file), spec);
        assert.ok(resolved.startsWith(khrRoot + path.sep), `${path.relative(viewerRoot, file)} imports ${spec} from outside src/khr-character`);
      } else {
        assert.ok(spec === 'three' || spec.startsWith('three/'), `${path.relative(viewerRoot, file)} imports package ${spec}`);
      }
    }
    assert.doesNotMatch(source, /lil-gui|tmp\/|KHR_TESTBED_DIR/);
  }
  assert.ok(fs.existsSync(path.join(moduleRoot, 'README.md')));
});

test('file keys in a look-at marker cannot overwrite the summary fields', () => {
  const summary = summarizeFile({ extensionsUsed: ['KHR_node_lookat_target'],
    nodes: [{ name: 'eye', extensions: { KHR_node_lookat_target: { node: '<script>', nodeName: 'x', pointer: '/x', hint: 'ACME_eye' } } }] });
  assert.deepEqual(summary.lookAtMarkers.items, [{ node: 0, nodeName: 'eye', pointer: '/nodes/0/extensions/KHR_node_lookat_target', hint: 'ACME_eye' }]);
});

test('the debug module never builds DOM from markup strings', () => {
  const files: string[] = [];
  const walk = (dir: string) => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith('.ts')) files.push(p); } };
  walk(moduleRoot);
  for (const file of files) assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /innerHTML|outerHTML|insertAdjacentHTML|document\.write/, file);
});

test('a KHR_character object in any extensions object breaks CH:39, not only at the root', () => {
  const checks = fileChecks({ extensionsUsed: ['KHR_character'], nodes: [{ extensions: { KHR_character: {} } }],
    materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0, extensions: { KHR_character: {} } } } }] });
  assert.deepEqual(checks.map((c) => [c.code, c.pointer]), [
    ['KHR_CHARACTER_LEGACY_OBJECT', '/nodes/0/extensions/KHR_character'],
    ['KHR_CHARACTER_LEGACY_OBJECT', '/materials/0/pbrMetallicRoughness/baseColorTexture/extensions/KHR_character'],
  ]);
});

test('the subject-point dashes are written into one preallocated buffer', () => {
  const out = new Float32Array(SUBJECT_DASHES * 6);
  const same = dashedSegments([0, 0, 0], [0, 0, -2], out);
  assert.equal(same, out);
  assert.deepEqual([...out.slice(0, 6)], [0, 0, 0, 0, 0, Math.fround(-2 / (2 * SUBJECT_DASHES))]);
  assert.ok(Math.abs(out[out.length - 1] - (-2 + 2 / (2 * SUBJECT_DASHES))) < 1e-6);
});

test('the ✖ SPEC badge text keeps at least 4.5:1 contrast', () => {
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a: string, b: string) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  assert.ok(ratio(VIOLATION_BADGE.background, VIOLATION_BADGE.text) >= 4.5);
  assert.equal(VIOLATION_BADGE.border, '#D55E00');
});

test('the device fact says when there is no WebGPU adapter instead of showing 0', () => {
  assert.equal(deviceFacts(2048)[0].value, '2048');
  assert.match(deviceFacts(0)[0].value, /no WebGPU adapter/);
});
