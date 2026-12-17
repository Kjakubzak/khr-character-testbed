// The viewer's own framing choice: fit the orbit camera to a subject's bounds.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fitOrbit, freeViewport } from '../src/viewerFraming.ts';

const near = (a: number, b: number, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} vs ${b}`);

test('fitOrbit puts the whole bounding sphere inside the narrower field of view', () => {
  const fit = fitOrbit({ min: [-0.5, 0, -0.2], max: [0.5, 1.7, 0.2] }, [0, 0, 1], 30, 1.5, { near: 0.1, far: 20 })!;
  const radius = Math.hypot(1, 1.7, 0.4) / 2;
  assert.deepEqual(fit.target, [0, 0.85, 0]);
  near(fit.position[2], radius * 1.15 / Math.sin(15 * Math.PI / 180));
  near(fit.position[0], 0); near(fit.position[1], 0.85);
  assert.deepEqual([fit.near, fit.far], [0.1, 20]);
  const portrait = fitOrbit({ min: [-0.5, 0, -0.2], max: [0.5, 1.7, 0.2] }, [0, 0, 1], 30, 0.5, { near: 0.1, far: 20 })!;
  near(portrait.position[2], radius * 1.15 / Math.sin(Math.atan(Math.tan(15 * Math.PI / 180) * 0.5)));
});

test('fitOrbit keeps the view direction and widens near and far only when the subject needs it', () => {
  const tiny = fitOrbit({ min: [0, 0, 0], max: [0.02, 0.02, 0.02] }, [3, 0, 4], 30, 1, { near: 0.1, far: 20 })!;
  const d = Math.hypot(...tiny.position.map((p, i) => p - tiny.target[i]) as [number, number, number]);
  near((tiny.position[0] - tiny.target[0]) / d, 0.6); near((tiny.position[2] - tiny.target[2]) / d, 0.8);
  assert.ok(tiny.near < d - 0.02 && tiny.near > 0);
  const huge = fitOrbit({ min: [-50, 0, -50], max: [50, 100, 50] }, [0, 0, 1], 30, 1, { near: 0.1, far: 20 })!;
  assert.ok(huge.far > huge.position[2] + 87);
  assert.equal(fitOrbit({ min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] }, [0, 0, 1], 30, 1, { near: 0.1, far: 20 }), null);
});

test('fitOrbit treats point-like bounds as a half-metre subject instead of landing on the point', () => {
  const point = fitOrbit({ min: [0, 1, 0], max: [0, 1, 0] }, [0, 0, 1], 30, 1, { near: 0.1, far: 20 })!;
  near(point.position[2], 0.5 * 1.15 / Math.sin(15 * Math.PI / 180));
  assert.deepEqual([point.near, point.far], [0.1, 20]);
});

test('freeViewport centres the view between the panels and reports the free aspect', () => {
  assert.deepEqual(freeViewport(1200, 800, { left: 460, right: 270 }), { shift: 95, aspect: 470 / 800 });
  assert.deepEqual(freeViewport(1200, 800, { left: 0, right: 0 }), { shift: 0, aspect: 1.5 });
  assert.equal(freeViewport(300, 800, { left: 280, right: 270 }).aspect, 120 / 800);
});
