// T-D5 and T-D4 pure parts of the debug module: camera-hint audit, default view, frustum shape, skeleton rows.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import {
  cameraHintAudit, describeProjection, frustumOutline, isStandardCameraRole, nearestMappedAncestors, recommendedDefaultView,
  labelStack, labelStackInto, retargetChain, retargetRows, summarizeFile, unmappedSkinJoints,
} from '../src/khr-character/debug/index.ts';
import { viewerRetarget } from '../src/viewerDebug.ts';

const readJson = (relative: string) => JSON.parse(fs.readFileSync(new URL(relative, import.meta.url), 'utf8'));
const camDefault = readJson('./fixtures/conformance/CAM-Default/CAM-Default.gltf');
const hint = (extra: object) => ({ node: 3, nodeName: 'n', role: 'portrait', camera: null, targetNode: null, label: null, displayName: 'n', nodeCamera: null, projection: null, pointer: '', ...extra });

test('camera-hint audit classes (CAM:60-64)', () => {
  assert.deepEqual(cameraHintAudit(hint({}), { bound: false }), { cls: 'absent', text: 'file has no camera for this hint: no projection (CAM:60)' });
  assert.deepEqual(cameraHintAudit(hint({ camera: 1, projection: 'orthographic' }), { bound: true }), { cls: 'derived', text: 'file camera 1 (orthographic), bound by three.js' });
  assert.deepEqual(cameraHintAudit(hint({ camera: 1 }), { bound: false }), { cls: 'warning', text: 'file camera 1, not bound by the loader' });
  assert.deepEqual(cameraHintAudit(hint({ nodeCamera: 2 }), { bound: false }),
    { cls: 'file', text: 'no camera in the hint; node.camera 2 present → no projection (CAM:60); camera 2 is ordinary core content' });
  assert.deepEqual(cameraHintAudit(hint({ camera: 2, nodeCamera: 2, projection: 'perspective' }), { bound: true }),
    { cls: 'file', text: 'hint camera = this node\'s own node.camera 2: valid, projection only (CAM:62,64)' });
});

test('default_view: lowest node index among default_view hints, a SHOULD for automatic choice only', () => {
  const summary = summarizeFile(camDefault);
  assert.equal(recommendedDefaultView(summary.cameraHints.items)?.nodeName, 'DefaultB');
  assert.equal(recommendedDefaultView(summary.cameraHints.items.filter((h) => h.role !== 'default_view')), null);
  assert.deepEqual(summary.cameraHints.items.map((h) => isStandardCameraRole(h.role)), [true, true, true, false, true]);
});

test('projection text comes from the file camera', () => {
  assert.equal(describeProjection(camDefault, 0), 'perspective, yfov 45.0°, znear 0.01, zfar 100');
  assert.equal(describeProjection({ cameras: [{ type: 'orthographic', orthographic: { xmag: 0.5, ymag: 0.97, znear: 0.1, zfar: 10 } }] }, 0), 'orthographic, xmag 0.5, ymag 0.97, znear 0.1, zfar 10');
  assert.equal(describeProjection({}, null), 'no projection in file');
});

test('frustum outline: a perspective pyramid or an orthographic box, −Z forward', () => {
  const perspective = frustumOutline({ type: 'perspective', perspective: { yfov: Math.PI / 2, aspectRatio: 2 } }, 1);
  assert.equal(perspective.length % 6, 0);
  const far = perspective.reduce((min, _, i) => (i % 3 === 2 ? Math.min(min, perspective[i]) : min), 0);
  assert.equal(far, -1);
  const xs = perspective.filter((_, i) => i % 3 === 0), ys = perspective.filter((_, i) => i % 3 === 1);
  // The far rectangle spans tan(yfov/2)·depth by aspect; a short tick above it marks +Y.
  assert.ok(Math.abs(Math.max(...ys) - 1.25) < 1e-9); assert.ok(Math.abs(Math.max(...xs) - 2) < 1e-9);
  assert.ok(ys.filter((y) => Math.abs(y - 1) < 1e-9).length >= 4);
  const box = frustumOutline({ type: 'orthographic', orthographic: { xmag: 0.5, ymag: 0.97 } }, 1);
  assert.ok(box.filter((_, i) => i % 3 === 2).includes(0), 'an orthographic box has a near face at the frame');
  assert.ok(Math.abs(Math.max(...box.filter((_, i) => i % 3 === 0)) - 0.5) < 1e-9);
  assert.deepEqual(frustumOutline(null, 0.3), [0, 0, 0, 0, 0, -0.3]);
});

test('skeleton: segments go to the nearest mapped ancestor; unmapped skin joints are listed, not errors', () => {
  const json = { nodes: [{ children: [1] }, { children: [2] }, { children: [3] }, { children: [4] }, {}], skins: [{ joints: [0, 1, 2, 3, 4] }] };
  assert.deepEqual(nearestMappedAncestors(json, new Set([0, 2, 4])), [[2, 0], [4, 2]]);
  assert.deepEqual(unmappedSkinJoints(json, new Set([0, 2, 4])), [1, 3]);
});

test('retarget rows: used, skipped by viewer policy, or refused; other sets are not read', () => {
  const roles = [{ role: 'hips', node: 1, nodeName: 'h' }, { role: 'leftEye', node: 2, nodeName: 'e' }, { role: 'head', node: 3, nodeName: 'x' }];
  const rows = retargetRows('vrm1_humanoid', roles, viewerRetarget);
  assert.deepEqual(rows.roles.map((r) => [r.role, r.status]), [['hips', 'used'], ['leftEye', 'skipped'], ['head', 'used']]);
  assert.equal(rows.roles[1].cls, 'policy');
  assert.ok(rows.missingRequired.includes('spine'));
  assert.equal(rows.refused, true);
  assert.equal(retargetRows('unity_humanoid_v1', roles, viewerRetarget).readBySet, false);
});

test('retarget chain: VRMA bone → KHR role → node → track, with skipped and unmapped bones', () => {
  const roles = [{ role: 'hips', node: 0 }, { role: 'spine', node: 1 }, { role: 'leftEye', node: 5 }, { role: 'jaw', node: 6 }];
  const activity = {
    clip: 'smartphone', sourceBones: ['hips', 'spine', 'leftEye', 'chest'],
    tracks: [{ bone: 'hips', track: 'Hips.quaternion' }, { bone: 'hips', track: 'Hips.position' }, { bone: 'spine', track: 'Spine.quaternion' }],
  };
  const chain = retargetChain('vrm1_humanoid', roles, activity, viewerRetarget);
  assert.deepEqual(chain.rows.map((r) => [r.bone, r.role, r.node, r.status, r.tracks]), [
    ['hips', 'hips', 0, 'driven', ['Hips.quaternion', 'Hips.position']],
    ['spine', 'spine', 1, 'driven', ['Spine.quaternion']],
    ['leftEye', 'leftEye', 5, 'skipped', []],
    ['chest', null, null, 'no role', []],
  ]);
  assert.deepEqual(chain.rings, [{ node: 0, role: 'hips', kind: 'driven' }, { node: 1, role: 'spine', kind: 'driven' }, { node: 5, role: 'leftEye', kind: 'skipped' }, { node: 6, role: 'jaw', kind: 'skipped' }]);
  assert.deepEqual(retargetChain('unity_humanoid_v1', roles, activity, viewerRetarget), { rows: [], rings: [] });
});

test('labelStack gives labels that share a point their own row, in order', () => {
  assert.deepEqual(labelStack([[0, 1, 2], [5, 5, 5], [0, 1, 2.0001], [0, 1, 2], null]), [0, 0, 1, 2, 0]);
});

test('labelStackInto stacks projected 2D points in place and leaves hidden (NaN) ones at row 0', () => {
  const xy = new Float32Array([0, 0, 0.5, 0.5, 0.01, 0.01, NaN, NaN, 0, 0.02, 9, 9]);
  const rows: number[] = [];
  labelStackInto(xy, 5, 0.04, rows);
  assert.deepEqual(rows, [0, 0, 1, 0, 2]);
});
