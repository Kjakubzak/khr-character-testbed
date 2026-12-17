import { test, expect, type Page } from '@playwright/test';

const viewer = 'http://127.0.0.1:5186';
const ready = (page: Page, id?: string) => expect(page.locator(id ? `#sample-card[data-state="ready"][data-sample="${id}"]` : '#sample-card[data-state="ready"]')).toHaveCount(1, { timeout: 90_000 });

test('Cam tab lists every hint with its audit; frusta overlay; look through and back', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`${viewer}/?sample=SC-Body&debug=cameras`);
  await ready(page, 'SC-Body');
  const inspector = page.locator('.khrdbg-inspector');
  await expect(inspector.locator('[role="tab"][aria-selected="true"]')).toHaveText(/Cam/);
  await expect(inspector).toContainText('Portrait');
  await expect(inspector).toContainText('file has no camera for this hint: no projection (CAM:60)');
  await expect(inspector).toContainText('subject point: node 5');
  await expect(page.locator('#css2d-element .khrdbg-label', { hasText: 'Portrait' })).toHaveCount(1);
  await expect(page.locator('#canvas')).toHaveAttribute('data-view', 'orbit');
  await inspector.getByRole('button', { name: 'Look through' }).first().click();
  await expect(page.locator('#canvas')).toHaveAttribute('data-view', 'hint 20');
  await expect(inspector).toContainText('Looking through Portrait');
  await inspector.getByRole('button', { name: 'Back to orbit' }).click();
  await expect(page.locator('#canvas')).toHaveAttribute('data-view', 'orbit');
  await page.locator('.lil-gui .controller.boolean', { hasText: 'Camera frusta' }).locator('input').uncheck();
  await expect(page.locator('#css2d-element .khrdbg-label')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('labels from different overlays at one spot are stacked, not drawn on top of each other', async ({ page }) => {
  await page.goto(`${viewer}/?sample=SC-Body&debug=cameras`);
  await ready(page, 'SC-Body');
  await page.locator('.lil-gui .controller.boolean', { hasText: 'File labels' }).locator('input').check();
  const frustum = page.locator('#css2d-element .khrdbg-label', { hasText: 'Portrait · portrait' });
  const file = page.locator('#css2d-element .khrdbg-label-file', { hasText: 'camera_hint' });
  await expect(frustum).toHaveCount(1);
  await expect(file).toHaveCount(1);
  await expect.poll(async () => {
    const a = (await frustum.boundingBox())!, b = (await file.boundingBox())!;
    return a.y + a.height <= b.y + 0.5 || b.y + b.height <= a.y + 0.5 || a.x + a.width <= b.x || b.x + b.width <= a.x;
  }).toBe(true);
});

test('overlay buttons in the inspector follow the host toggles', async ({ page }) => {
  await page.goto(`${viewer}/?sample=SC-Body&debug=cameras`);
  await ready(page, 'SC-Body');
  const inspector = page.locator('.khrdbg-inspector');
  const frusta = inspector.getByRole('button', { name: 'Frusta in the viewport' });
  await expect(frusta).toHaveAttribute('aria-pressed', 'true');
  await page.locator('.lil-gui .controller.boolean', { hasText: 'Camera frusta' }).locator('input').uncheck();
  await expect(frusta).toHaveAttribute('aria-pressed', 'false');
  await page.locator('.lil-gui .controller.boolean', { hasText: 'File labels' }).locator('input').check();
  await inspector.locator('[role="tab"]', { hasText: 'File' }).click();
  await expect(inspector.getByRole('button', { name: 'File labels in the viewport' })).toHaveAttribute('aria-pressed', 'true');
  await inspector.getByRole('button', { name: 'File labels in the viewport' }).click();
  await expect(page.locator('.lil-gui .controller.boolean', { hasText: 'File labels' }).locator('input')).not.toBeChecked();
});

test('the Looking through banner clears when the host returns to orbit or Debug turns off', async ({ page }) => {
  await page.goto(`${viewer}/?sample=SC-Body&debug=cameras`);
  await ready(page, 'SC-Body');
  const inspector = page.locator('.khrdbg-inspector');
  const banner = inspector.locator('.khrdbg-banner');
  await inspector.getByRole('button', { name: 'Look through' }).first().click();
  await expect(banner).toBeVisible();
  await page.locator('#frame-subject').click();
  await expect(page.locator('#canvas')).toHaveAttribute('data-view', 'orbit');
  await expect(banner).toBeHidden();
  await inspector.getByRole('button', { name: 'Look through' }).first().click();
  await expect(banner).toBeVisible();
  await page.keyboard.press('d');
  await page.keyboard.press('d');
  await expect(page.locator('#canvas')).toHaveAttribute('data-view', 'orbit');
  await expect(banner).toBeHidden();
});

test('Frame all hints fits the orbit camera to the model and every hint', async ({ page }) => {
  await page.goto(`${viewer}/?sample=SC-Body&debug=cameras`);
  await ready(page, 'SC-Body');
  const hintOnScreen = () => page.evaluate(() => {
    const { scene, camera, THREE } = (window as any).khrViewer;
    const p = scene.getObjectByName('PortraitCamera').getWorldPosition(new THREE.Vector3()).project(camera);
    return Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1 && p.z < 1;
  });
  await page.evaluate(() => { const { camera } = (window as any).khrViewer; camera.position.set(0, -5, 0.5); camera.lookAt(0, -10, 0); camera.updateMatrixWorld(); });
  expect(await hintOnScreen()).toBe(false);
  await page.locator('.khrdbg-inspector').getByRole('button', { name: 'Frame all hints' }).click();
  await expect.poll(hintOnScreen).toBe(true);
  await expect(page.locator('#canvas')).toHaveAttribute('data-view', 'orbit');
});

test('Cam tab lists hints whose pose is undefined (zero scale) and offers no look-through for them', async ({ page }) => {
  await page.goto(`${viewer}/?sample=SC-Body&debug=cameras`);
  await ready(page, 'SC-Body');
  const inspector = page.locator('.khrdbg-inspector');
  const undefinedList = inspector.locator('.khrdbg-zero-scale');
  await expect(undefinedList).toHaveCount(0);
  await page.evaluate(() => (window as any).khrViewer.scene.getObjectByName('PortraitCamera').scale.set(1, 0, 1));
  await expect(undefinedList).toContainText('Portrait');
  await expect(undefinedList).toContainText('pose undefined (zero scale)');
  await expect(inspector.getByRole('button', { name: 'Look through' }).first()).toBeDisabled();
  await page.evaluate(() => (window as any).khrViewer.scene.getObjectByName('PortraitCamera').scale.set(1, 1, 1));
  await expect(undefinedList).toHaveCount(0);
  await expect(inspector.getByRole('button', { name: 'Look through' }).first()).toBeEnabled();
});

test('Skel tab: roles per set, the retarget card, and role labels on request', async ({ page }) => {
  await page.goto(`${viewer}/?sample=proxy&debug=skeleton`);
  await ready(page, 'proxy');
  const inspector = page.locator('.khrdbg-inspector');
  await expect(inspector.locator('[role="tab"][aria-selected="true"]')).toHaveText(/Skel/);
  await expect(inspector).toContainText('vrm1_humanoid · 28 roles');
  await expect(inspector).toContainText('rest data from reference pose #0 t_pose');
  await expect(inspector.locator('tr', { hasText: 'hips' }).first()).toBeVisible();
  await expect(inspector.locator('th', { hasText: 'three.js' })).toHaveCount(0);
  await expect(inspector).toContainText('three.js kept node.name for every role in this set');
  await inspector.getByRole('button', { name: 'Role labels' }).click();
  await expect(page.locator('#css2d-element .khrdbg-label', { hasText: 'hips' })).toHaveCount(1);
  await page.locator('#sample-select').selectOption('SC-Body');
  await ready(page, 'SC-Body');
  await expect(inspector).toContainText('unity_humanoid_v1 · 19 roles');
  await expect(inspector).toContainText('does not read this set');
});

test('Skel tab: while a VRM animation plays, the retarget chain card and rings follow it', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`${viewer}/?sample=proxy&debug=skeleton`);
  await ready(page, 'proxy');
  const inspector = page.locator('.khrdbg-inspector');
  await expect(inspector).toContainText('No VRM animation is playing');
  await page.locator('.lil-gui .controller.option', { hasText: 'vrmAnimation' }).locator('select').selectOption('smartphone');
  const chain = inspector.locator('.khrdbg-chain');
  await expect(chain).toContainText('smartphone', { timeout: 30_000 });
  const hips = chain.locator('tr', { hasText: /^hips/ }).first();
  await expect(hips).toContainText('#0');
  await expect(hips).toContainText('.quaternion');
  await expect(hips).toContainText('driven');
  await expect(chain.locator('tr', { hasText: 'no role' }).first()).toBeVisible();
  const rings = () => page.evaluate(() => (window as any).khrViewer.scene.getObjectByName('khrdbg-retarget-rings')?.children.length ?? 0);
  await expect.poll(rings).toBeGreaterThan(20);
  await page.locator('.lil-gui .controller.option', { hasText: 'vrmAnimation' }).locator('select').selectOption('none');
  await expect(inspector).toContainText('No VRM animation is playing');
  await expect.poll(rings).toBe(0);
  expect(errors).toEqual([]);
});

test('opt-in: pubchar shows three hints, the orthographic binding and the default_view star', async ({ page }) => {
  test.skip(!process.env.KHR_BROWSER_LARGE_SAMPLES, 'set KHR_BROWSER_LARGE_SAMPLES=1 (large sample download or fetch-samples)');
  await page.goto(`${viewer}/?sample=pubchar&debug=cameras`);
  await ready(page, 'pubchar');
  const inspector = page.locator('.khrdbg-inspector');
  await expect(inspector.locator('.khrdbg-hint')).toHaveCount(3);
  await expect(inspector).toContainText('OrthographicCamera');
  await expect(inspector).toContainText('★ recommended default view');
  await inspector.getByRole('button', { name: 'Frame all hints' }).click();
  const labels = page.locator('#css2d-element .khrdbg-label');
  await expect(labels).toHaveCount(4);
  await expect.poll(() => labels.evaluateAll((nodes) => nodes.every((node) => {
    const r = node.getBoundingClientRect();
    return getComputedStyle(node).display !== 'none' && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
  }))).toBe(true);
});
