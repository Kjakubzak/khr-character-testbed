// T-D3 pure parts of the debug module: suppression maths, graph, mapping fan-out, composition classes.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { compositionClass, mappingFanOut, movedComponents, suppressionGraph, suppressionTerms } from '../src/khr-character/debug/index.ts';
import { KHRCharacterExpression } from '../src/khr-character/expressions/KHRCharacterExpression.ts';
import { KHRCharacterExpressionManager } from '../src/khr-character/expressions/KHRCharacterExpressionManager.ts';

const golden = (name: string) => JSON.parse(fs.readFileSync(new URL(`./fixtures/semantics/${name}.semantics.json`, import.meta.url), 'utf8'));
const pubchar = golden('pubchar'), face = golden('SC-FacePlus');
const drivers = (count: number, set: Record<number, number>) => Array.from({ length: count }, (_, i) => set[i] ?? 0);
const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

test('v = u·(1 − clamp(Σ)); block is strict >; every term reads u', () => {
  const items = pubchar.expressions.items;
  const atZero = suppressionTerms(items, drivers(188, { 70: 0, 78: 0.8 }));
  const target78 = atZero.find((t) => t.target === 78)!;
  assert.equal(target78.terms.length, 2);
  assert.deepEqual(target78.terms.map((term) => term.contribution), [0, 0]);
  close(target78.v, 0.8);
  const blinking = suppressionTerms(items, drivers(188, { 70: 0.001, 72: 1, 78: 0.8 })).find((t) => t.target === 78)!;
  assert.deepEqual(blinking.terms.map((term) => [term.source, term.type, term.contribution]), [[70, 'block', 1], [72, 'block', 1]]);
  close(blinking.sum, 2); close(blinking.clamped, 1); close(blinking.v, 0);
  // A suppressed source still suppresses: terms read u, never v.
  const chained = [{ index: 0, suppressions: [{ target: 1, type: 'blend', amount: 1 }] }, { index: 1, suppressions: [{ target: 2, type: 'blend', amount: 1 }] }, { index: 2, suppressions: [] }];
  const result = suppressionTerms(chained, [1, 0.5, 1]);
  close(result.find((t) => t.target === 1)!.v, 0); close(result.find((t) => t.target === 2)!.v, 0.5);
});

test('blend uses amount·u, custom types contribute 0, threshold is ignored on blend', () => {
  const happy = suppressionTerms(face.expressions.items, drivers(9, { 6: 1, 7: 0.25 })).find((t) => t.target === 6)!;
  assert.deepEqual(happy.terms.map((term) => [term.source, term.type, term.amount]), [[7, 'blend', 1]]);
  close(happy.terms[0].contribution, 0.25); close(happy.v, 0.75);
  const custom = suppressionTerms([{ index: 0, suppressions: [{ target: 1, type: 'ACME_mask', amount: 1 }, { target: 1, type: 'blend', amount: 0.5, threshold: 0.9 }] }, { index: 1, suppressions: [] }], [0.4, 1]);
  assert.deepEqual(custom[0].terms.map((term) => term.contribution), [0, 0.2]);
  assert.equal(custom[0].terms[0].note, 'custom type: contributes 0');
  assert.equal(custom[0].terms[1].note, 'threshold ignored on blend');
});

test('the debug maths equals the loader runtime on random drivers', () => {
  const m = new KHRCharacterExpressionManager({ scene: new THREE.Group() } as GLTF);
  for (const item of pubchar.expressions.items) {
    const e = new KHRCharacterExpression(item.name, item.index, 1);
    e.suppressions = item.suppressions;
    m.registerExpression(e);
  }
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let round = 0; round < 20; round++) {
    const u = drivers(188, { 70: random() < 0.5 ? 0 : random(), 72: random() < 0.5 ? 0 : random(), 78: random(), 79: random() });
    const expected = m.evaluate(u).effectiveDrivers;
    for (const target of suppressionTerms(pubchar.expressions.items, u)) close(target.v, expected[target.target]);
  }
});

test('suppression graph: pubchar has 2 sources and 4 edges; SC-FacePlus one blend edge', () => {
  const graph = suppressionGraph(pubchar.expressions.items);
  assert.deepEqual(graph.sources.map((s) => s.index), [70, 72]);
  assert.deepEqual(graph.targets.map((s) => s.index), [78, 79]);
  assert.equal(graph.edges.length, 4);
  assert.deepEqual(graph.edges.map((e) => e.label), ['block >0 ×1', 'block >0 ×1', 'block >0 ×1', 'block >0 ×1']);
  assert.deepEqual(suppressionGraph(face.expressions.items).edges.map((e) => [e.source, e.target, e.label]), [[7, 6, 'blend ×1']]);
});

test('mapping fan-out: mappedNative is the clamped sum of input·weight (MP:75-91), then suppression applies', () => {
  const set = pubchar.expressionMappings.items.find((s: any) => s.set === 'vrm1_expressions');
  const fan = mappingFanOut(set, pubchar.expressions.items, { blinkLeft: 1, lookUp: 0.6, relaxed: 1, blink: 1 });
  const blinkLeft = fan.rows.find((r) => r.key === 'blinkLeft')!;
  assert.deepEqual(blinkLeft.sources.map((s) => [s.expression, s.name, s.weight]), [[70, 'lidUpper_L_locYneg', 1], [66, pubchar.expressions.items[66].name, 1]]);
  close(fan.native[70].sum, 1 + 0.3 + 1); close(fan.native[70].value, 1);
  close(fan.native[78].value, 0.6);
  const v = suppressionTerms(pubchar.expressions.items, fan.vector).find((t) => t.target === 78)!;
  close(v.v, 0);
  assert.equal(mappingFanOut(set, pubchar.expressions.items, { blinkLeft: 2 }).rows.find((r) => r.key === 'blinkLeft')!.input, 1);
});

test('composition classes: additive is SPEC-CALC; scale, quaternion and discrete are POLICY', () => {
  assert.equal(compositionClass('additive').cls, 'specCalc');
  assert.deepEqual(['scale', 'quaternion', 'discrete'].map((k) => compositionClass(k as any).cls), ['policy', 'policy', 'policy']);
  assert.match(compositionClass('scale').note, /JT:98 \/ TT:111/);
});

test('moved components are those where sample − neutral ≠ 0, largest first, capped', () => {
  const moved = movedComponents({ components: [0, 1, 2, 3], sample: [0, 0.5, 0, -0.9], neutral: [0, 0, 0, 0] }, 10);
  assert.deepEqual(moved.shown.map((m) => m.component), [3, 1]); assert.equal(moved.more, 0);
  const many = movedComponents({ components: [...Array(14).keys()], sample: Array(14).fill(1), neutral: Array(14).fill(0) }, 10);
  assert.equal(many.shown.length, 10); assert.equal(many.more, 4);
});
