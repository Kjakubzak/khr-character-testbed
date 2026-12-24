import { test, expect } from '@playwright/test';

const host = 'http://127.0.0.1:5186/tests/browser/debug-host.html';

test('the debug module mounts in a bare three.js page without the viewer', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(host);
  await expect(page.locator('#status')).toHaveText('Ready');
  await expect(page.locator('#sample-select, .lil-gui, #credits')).toHaveCount(0);
  await expect(page.locator('#panel .khrdbg-root')).toHaveCount(1);
  await expect(page.locator('#legend .khrdbg-chip')).toHaveCount(8);
  for (const tab of ['Policy', 'File', 'Diag']) await expect(page.locator('#panel [role="tab"]', { hasText: tab })).toHaveCount(1);
  await expect(page.locator('#panel [role="tab"][aria-selected="true"]')).toHaveText(/File/);
  await expect(page.locator('#panel')).toContainText('listing-only designation');
  await expect(page.locator('#panel')).toContainText('9 expression · 0 reference pose · 0 other');
  expect(await page.evaluate(() => [...document.querySelectorAll('[class*="khrdbg-"]')]
    .filter((node) => !node.closest('#panel') && !node.closest('#legend')).length)).toBe(0);
  expect(await page.evaluate(() => [...document.styleSheets].flatMap((sheet) => [...sheet.cssRules])
    .filter((rule) => rule instanceof CSSStyleRule && !rule.selectorText.split(',').every((s) => s.includes('.khrdbg-'))).length)).toBe(0);
  await page.evaluate(() => (window as any).debugHost.debug.dispose());
  await expect(page.locator('.khrdbg-root')).toHaveCount(0);
  await expect(page.locator('#khrdbg-style')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('disposing the module while it drives a mapping set hands the drivers back to the host', async ({ page }) => {
  await page.goto(host);
  await expect(page.locator('#status')).toHaveText('Ready');
  await page.locator('#panel [role="tab"]', { hasText: 'Expr' }).click();
  await page.locator('#panel input[aria-label="input Smile"]').fill('1');
  expect(await page.evaluate(() => (window as any).debugHost.modes)).toEqual(['mapped']);
  await page.evaluate(() => { const { debug } = (window as any).debugHost; debug.dispose(); debug.dispose(); });
  expect(await page.evaluate(() => (window as any).debugHost.modes)).toEqual(['mapped', 'direct']);
  await expect(page.locator('.khrdbg-root')).toHaveCount(0);
});

test('two instances on one page keep their tab ids apart', async ({ page }) => {
  await page.goto(host);
  await expect(page.locator('#status')).toHaveText('Ready');
  await page.evaluate(async () => {
    const { createKHRCharacterDebug } = await import('/src/khr-character/debug/index.ts');
    const { gltf, scene } = (window as any).debugHost;
    const extra = document.createElement('div'); extra.id = 'second'; document.body.append(extra);
    (window as any).second = createKHRCharacterDebug({ container: extra, gltf, scene });
  });
  const ids = await page.evaluate(() => [...document.querySelectorAll('[role="tab"]')].map((t) => t.id));
  expect(ids.length).toBe(12);
  expect(new Set(ids).size).toBe(12);
  await page.locator('#second [role="tab"]', { hasText: 'File' }).click();
  await expect(page.locator('#panel [role="tab"][aria-selected="true"]')).toHaveText(/File/);
  await expect(page.locator('#second [role="tab"][aria-selected="true"]')).toHaveText(/File/);
});

test('retarget rings face the camera the host renders with, after setCamera', async ({ page }) => {
  await page.goto(`${host}?sample=proxy`);
  await expect(page.locator('#status')).toHaveText('Ready');
  const result = await page.evaluate(async () => {
    const { createKHRCharacterDebug } = await import('/src/khr-character/debug/index.ts');
    const { gltf, scene, THREE } = (window as any).debugHost;
    const orbit = new THREE.PerspectiveCamera(); orbit.position.set(0, 1, 3); orbit.lookAt(0, 1, 0);
    const side = new THREE.PerspectiveCamera(); side.position.set(3, 1, 0); side.lookAt(0, 1, 0);
    const extra = document.createElement('div'); document.body.append(extra);
    const debug = createKHRCharacterDebug({ container: extra, gltf, scene, camera: orbit, overlays: { retarget: true },
      retarget: { setId: 'vrm1_humanoid', skipped: [], required: [], label: 'test', restFromTPose: false },
      retargetActivity: { clip: 'c', sourceBones: ['hips'], tracks: [{ bone: 'hips', track: 'hips.quaternion' }] } });
    const ring = () => scene.getObjectByName('khrdbg-retarget-rings').children[0];
    debug.update(0);
    const first = ring().quaternion.angleTo(orbit.quaternion);
    debug.setCamera(side);
    debug.update(0);
    return { first, second: ring().quaternion.angleTo(side.quaternion) };
  });
  expect(result.first).toBeLessThan(1e-6);
  expect(result.second).toBeLessThan(1e-6);
});

test('the bindings outline stops at objects that belong to another node', async ({ page }) => {
  await page.goto(host);
  await expect(page.locator('#status')).toHaveText('Ready');
  const counts = await page.evaluate(async () => {
    const { createKHRCharacterDebug } = await import('/src/khr-character/debug/index.ts');
    const { gltf, scene, THREE } = (window as any).debugHost;
    const face = scene.getObjectByName('Face');
    const outlines = () => {
      const extra = document.createElement('div'); document.body.append(extra);
      const debug = createKHRCharacterDebug({ container: extra, gltf, scene, overlays: { bindings: true } });
      const n = scene.getObjectByName('khrdbg-bindings').children.filter((o: any) => o.isLineSegments).length;
      debug.dispose();
      return n;
    };
    const before = outlines();
    const child = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    child.morphTargetInfluences = [0];
    gltf.parser.associations.set(child, { nodes: 99 });
    face.add(child);
    return { before, after: outlines() };
  });
  expect(counts.before).toBeGreaterThan(0);
  expect(counts.after).toBe(counts.before);
});

test('without a host CSS2DRenderer, the module draws its labels into the labelLayer it is given', async ({ page }) => {
  await page.goto(`${host}?sample=SC-Body`);
  await expect(page.locator('#status')).toHaveText('Ready');
  const counts = await page.evaluate(async () => {
    const { createKHRCharacterDebug } = await import('/src/khr-character/debug/index.ts');
    const { gltf, scene, THREE } = (window as any).debugHost;
    const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 50); camera.position.set(0, 1, 4); camera.lookAt(0, 1, 0);
    const layer = Object.assign(document.createElement('div'), { id: 'labels' });
    layer.style.cssText = 'position:fixed;inset:0;pointer-events:none';
    document.body.append(layer);
    const extra = document.createElement('div'); document.body.append(extra);
    const debug = createKHRCharacterDebug({ container: extra, gltf, scene, camera, labelLayer: layer, overlays: { fileLabels: true } });
    debug.update(0);
    const drawn = layer.querySelectorAll('.khrdbg-label-file').length;
    debug.dispose();
    return { drawn, after: layer.childElementCount };
  });
  expect(counts.drawn).toBeGreaterThan(0);
  expect(counts.after).toBe(0);
});

test('in its own labelLayer, the module shows one of two labels at the same spot', async ({ page }) => {
  await page.goto(`${host}?sample=SC-Body`);
  await expect(page.locator('#status')).toHaveText('Ready');
  const result = await page.evaluate(async () => {
    const { createKHRCharacterDebug } = await import('/src/khr-character/debug/index.ts');
    const { gltf, scene, THREE } = (window as any).debugHost;
    const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 50); camera.position.set(0, 1, 4); camera.lookAt(0, 1, 0);
    const layer = Object.assign(document.createElement('div'), { id: 'labels' });
    layer.style.cssText = 'position:fixed;inset:0;pointer-events:none';
    document.body.append(layer);
    const extra = document.createElement('div'); document.body.append(extra);
    const debug = createKHRCharacterDebug({ container: extra, gltf, scene, camera, labelLayer: layer, overlays: { cameras: true, fileLabels: true } });
    debug.update(0);
    const atHint = /^(Portrait · portrait|#20 camera_hint)/;
    const objects: any[] = [];
    scene.traverse((o: any) => { if (o.isCSS2DObject && atHint.test(o.element.textContent)) objects.push(o); });
    const world = objects.map((o) => o.getWorldPosition(new THREE.Vector3()));
    const drawn = [...layer.querySelectorAll('.khrdbg-label')].filter((e: any) => atHint.test(e.textContent) && e.style.display !== 'none').length;
    debug.dispose();
    return { count: objects.length, apart: world.length === 2 ? world[0].distanceTo(world[1]) : -1, visible: objects.filter((o) => o.visible).length, drawn };
  });
  expect(result.count).toBe(2);
  expect(result.apart).toBeLessThan(1e-4);
  expect(result.visible).toBe(1);
  expect(result.drawn).toBe(1);
});
