// Pure parts of the remaining debug overlays: label placement, file labels, expression bindings, retarget chain, plugin sources.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import { LABEL_GAP, MAX_LABELS, classifyBindingTarget, fileLabelTargets, placeLabels } from '../src/khr-character/debug/index.ts';

const readJson = (relative: string) => JSON.parse(fs.readFileSync(new URL(relative, import.meta.url), 'utf8'));

test('file labels: one index label per node that carries KHR data, words from the file', () => {
  const camDefault = readJson('./fixtures/conformance/CAM-Default/CAM-Default.gltf');
  assert.deepEqual(fileLabelTargets(camDefault), [
    { node: 2, text: '#2 camera_hint default_view → #4' },
    { node: 3, text: '#3 camera_hint portrait "Face" → #4' },
    { node: 5, text: '#5 camera_hint default_view' },
    { node: 7, text: '#7 camera_hint ACME_inspect "Inspection"' },
    { node: 9, text: '#9 camera_hint default_view' },
  ]);
  const json = { nodes: [{ mesh: 0, extensions: { KHR_node_visibility_hint: { roles: ['first_person'] }, KHR_node_visibility: { visible: false } } },
    { extensions: { KHR_node_lookat_target: {} } }, { mesh: 1 }],
    meshes: [{ primitives: [{}] }, { primitives: [{ extensions: { KHR_mesh_primitive_visibility_hint: { roles: ['third_person'] } } }] }] };
  assert.deepEqual(fileLabelTargets(json).map((l) => l.text), ['#0 visibility_hint first_person · visibility false', '#1 lookat_target', '#2 mesh 1 prim 0 visibility third_person']);
});

test('expression binding targets: morph weights, joint TRS, texture-transform slots', () => {
  assert.deepEqual(classifyBindingTarget('/nodes/3/weights'), { kind: 'mesh', node: 3 });
  assert.deepEqual(classifyBindingTarget('/nodes/12/rotation'), { kind: 'joint', node: 12, property: 'rotation' });
  assert.deepEqual(classifyBindingTarget('/materials/1/pbrMetallicRoughness/baseColorTexture/extensions/KHR_texture_transform/offset'),
    { kind: 'texture', material: 1, slot: 'pbrMetallicRoughness/baseColorTexture', property: 'offset' });
  assert.equal(classifyBindingTarget('/meshes/0/weights'), null);
});

const rect = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });

test('label placement: overlapping labels after the first are skipped', () => {
  assert.deepEqual(placeLabels([rect(0, 0, 100, 14), rect(10, 5, 100, 14), rect(0, 20, 100, 14)], 24), [true, false, true]);
});

test('label placement: a finger cluster keeps one label, the nearest (first) one', () => {
  const placed = placeLabels(Array.from({ length: 15 }, (_, i) => rect(300 + i, 300 + i, 120, 14)), 24);
  assert.equal(placed.filter(Boolean).length, 1);
  assert.equal(placed[0], true);
});

test('label placement: touching edges need a gap of LABEL_GAP pixels', () => {
  assert.equal(LABEL_GAP, 2);
  assert.deepEqual(placeLabels([rect(0, 0, 50, 14), rect(0, 14.5, 50, 14)], 24), [true, false]);
  assert.deepEqual(placeLabels([rect(0, 0, 50, 14), rect(0, 16, 50, 14)], 24), [true, true]);
});

test('label placement: the cap counts only placed labels and defaults to MAX_LABELS', () => {
  const rects = [...Array.from({ length: 10 }, () => rect(0, 0, 10, 10)), ...Array.from({ length: 5 }, (_, i) => rect(100 + i * 40, 0, 10, 10))];
  const placed = placeLabels(rects, 3);
  assert.equal(placed.filter(Boolean).length, 3);
  assert.ok(placed[0] && placed[10] && placed[11]);
  assert.equal(MAX_LABELS, 24);
  assert.equal(placeLabels(Array.from({ length: 40 }, (_, i) => rect(0, i * 20, 10, 10))).filter(Boolean).length, MAX_LABELS);
});

test('label placement: a label wholly outside the viewport is not placed and does not use up the cap', () => {
  const placed = placeLabels([rect(-200, 0, 100, 14), rect(0, 900, 100, 14), rect(10, 10, 100, 14), rect(10, 40, 100, 14)], 2, { width: 800, height: 600 });
  assert.deepEqual(placed, [false, false, true, true]);
  assert.deepEqual(placeLabels([rect(-50, 0, 100, 14)], 24, { width: 800, height: 600 }), [true]);
});
