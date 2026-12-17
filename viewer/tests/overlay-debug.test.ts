// Pure parts of the remaining debug overlays: file labels, expression bindings, retarget chain, plugin sources.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import { fileLabelTargets } from '../src/khr-character/debug/index.ts';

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
