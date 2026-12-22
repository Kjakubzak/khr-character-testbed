import { test, expect, type Page } from '@playwright/test';

const viewer = 'http://127.0.0.1:5186';
const ready = (page: Page, id?: string) => expect(page.locator(id ? `#sample-card[data-state="ready"][data-sample="${id}"]` : '#sample-card[data-state="ready"]')).toHaveCount(1, { timeout: 90_000 });

test('Debug off builds nothing; D toggles it; D is ignored while typing', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(viewer);
  await ready(page, 'hero');
  await expect(page.locator('.lil-gui').first()).toContainText('Debug mode');
  await expect(page.locator('[class*="khrdbg-"]')).toHaveCount(0);
  expect(await page.evaluate(() => { const names: string[] = []; (window as any).khrViewer.scene.traverse((o: any) => { if (/^khrdbg/.test(o.name)) names.push(o.name); }); return names; })).toEqual([]);
  expect(await page.locator('#khrdbg-style').count()).toBe(0);
  await page.locator('.lil-gui input[type="text"], .lil-gui input[type="number"]').first().focus();
  await page.keyboard.press('d');
  await expect(page.locator('[class*="khrdbg-"]')).toHaveCount(0);
  await page.locator('canvas').click({ position: { x: 600, y: 400 } });
  await page.keyboard.press('d');
  await expect(page.locator('.khrdbg-inspector')).toBeVisible();
  await expect(page.locator('.khrdbg-legend')).toBeVisible();
  await page.keyboard.press('d');
  await expect(page.locator('.khrdbg-inspector')).toBeHidden();
  await expect(page.locator('.khrdbg-legend')).toBeHidden();
  await page.locator('.lil-gui .controller.boolean', { hasText: 'Debug mode' }).locator('input').check();
  await expect(page.locator('.khrdbg-inspector')).toBeVisible();
  expect(errors).toEqual([]);
});

test('?debug=1 opens the Policy tab with the viewer choices; legend chips focus one class', async ({ page }) => {
  await page.goto(`${viewer}/?debug=1`);
  await ready(page, 'hero');
  const inspector = page.locator('.khrdbg-inspector');
  await expect(inspector.locator('[role="tab"][aria-selected="true"]')).toHaveText(/Policy/);
  await expect(inspector).toContainText('fov 30°');
  await expect(inspector).toContainText('follows the SHOULD in JT:98 / TT:111');
  await page.locator('.khrdbg-legend .khrdbg-chip', { hasText: 'POLICY' }).click();
  await expect(page.locator('.khrdbg-root').first()).toHaveAttribute('data-khrdbg-focus', 'policy');
  await inspector.locator('[role="tab"]', { hasText: 'File' }).click();
  await expect(inspector).toContainText('listing-only designation');
});

test('?debug=diagnostics shows the hero legacy-role warnings; Shift+H hides all debug UI but the credits', async ({ page }) => {
  await page.goto(`${viewer}/?debug=diagnostics`);
  await ready(page, 'hero');
  const inspector = page.locator('.khrdbg-inspector');
  await expect(inspector.locator('[role="tab"][aria-selected="true"]')).toHaveText(/Diag/);
  await expect(inspector).toContainText('legacy single "role": hint ignored');
  await expect(inspector).toContainText('NVH:40');
  await expect(inspector.locator('.khrdbg-source', { hasText: 'parseVisibilityHintRoles.ts' }).first()).toBeVisible();
  await page.keyboard.press('Shift+H');
  await expect(inspector).toBeHidden();
  await expect(page.locator('.khrdbg-legend')).toBeHidden();
  await expect(page.locator('#credits')).toBeVisible();
  await page.keyboard.press('Shift+H');
  await expect(inspector).toBeVisible();
});

test('Debug mode follows a newly picked sample', async ({ page }) => {
  await page.goto(`${viewer}/?debug=file`);
  await ready(page, 'hero');
  await page.locator('#sample-select').selectOption('proxy');
  await ready(page, 'proxy');
  await expect(page.locator('.khrdbg-inspector')).toContainText('proxy.glb');
  await expect(page.locator('.khrdbg-inspector')).toContainText('0 expression · 1 reference pose · 1 other');
});

test('legend fits one row at 1200 px; references wrap; the Expr filter shows its whole placeholder', async ({ page }) => {
  await page.goto(`${viewer}/?sample=SC-FacePlus&debug=expressions`);
  await ready(page, 'SC-FacePlus');
  const chips = page.locator('.khrdbg-legend .khrdbg-chip:visible, .khrdbg-legend .khrdbg-more');
  const centres = await chips.evaluateAll((nodes) => nodes.map((n) => { const r = n.getBoundingClientRect(); return r.top + r.height / 2; }));
  expect(Math.max(...centres) - Math.min(...centres)).toBeLessThan(4);
  expect(await page.locator('.khrdbg-ref').first().evaluate((n) => getComputedStyle(n).overflowWrap)).toBe('anywhere');
  const filter = page.locator('.khrdbg-inspector input[type="search"]');
  expect(await filter.evaluate((n: HTMLInputElement) => {
    const probe = document.createElement('span'); probe.style.font = getComputedStyle(n).font; probe.textContent = n.placeholder;
    document.body.append(probe); const width = probe.getBoundingClientRect().width; probe.remove();
    return n.clientWidth - 16 >= width;
  })).toBe(true);
  await page.locator('.khrdbg-legend .khrdbg-more').click();
  await expect(page.locator('.khrdbg-legend .khrdbg-chip', { hasText: 'HOST-DEFINED' })).toBeVisible();
});

test('File labels put index labels from the file on nodes with KHR data', async ({ page }) => {
  await page.goto(`${viewer}/?sample=SC-Body&debug=file`);
  await ready(page, 'SC-Body');
  await page.locator('.khrdbg-inspector').getByRole('button', { name: 'File labels in the viewport' }).click();
  await expect(page.locator('#css2d-element .khrdbg-label', { hasText: '#20 camera_hint portrait "Portrait" → #5' })).toHaveCount(1);
  await expect(page.locator('.lil-gui .controller.boolean', { hasText: 'File labels' }).locator('input')).toBeChecked();
});

test('turning Debug on closes About so the whole sample card shows above the inspector', async ({ page }) => {
  await page.goto(`${viewer}/?sample=SC-Body`);
  await ready(page, 'SC-Body');
  await page.locator('#about summary').click();
  await expect(page.locator('#about')).toHaveAttribute('open', '');
  await page.keyboard.press('d');
  await expect(page.locator('.khrdbg-inspector')).toBeVisible();
  await expect(page.locator('#about')).not.toHaveAttribute('open', '');
  expect(await page.locator('#info').evaluate((info) => info.scrollHeight <= info.clientHeight + 1)).toBe(true);
  expect(await page.locator('#info').evaluate((info) => getComputedStyle(info).maxHeight)).toBe('none');
});

test('the Debug folder sits under Debug mode, above the expression sliders', async ({ page }) => {
  await page.goto(`${viewer}/?sample=SC-FacePlus`);
  await ready(page, 'SC-FacePlus');
  const titles = () => page.locator('.lil-gui.root > .children > .lil-gui > .title').allTextContents();
  const before = await titles();
  expect(before).not.toContain('Debug');
  await page.locator('.lil-gui .controller.boolean', { hasText: 'Debug mode' }).locator('input').check();
  await expect.poll(titles).toEqual(['Debug', ...before]);
  await page.locator('.lil-gui .controller.boolean', { hasText: 'Debug mode' }).locator('input').uncheck();
  await expect(page.locator('.lil-gui.root > .children > .lil-gui', { hasText: 'Camera frusta' })).toBeHidden();
});

test('a file with no animations says so instead of drawing an empty partition bar', async ({ page }) => {
  await page.goto(`${viewer}/?sample=VH-Node&debug=file`);
  await ready(page, 'VH-Node');
  const inspector = page.locator('.khrdbg-inspector');
  await expect(inspector.locator('.khrdbg-section', { hasText: 'Animations' })).toContainText('No animations');
  await expect(inspector.locator('.khrdbg-partition')).toHaveCount(0);
});
