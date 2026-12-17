import { test, expect } from '@playwright/test';

const viewer = 'http://127.0.0.1:5186';

test('Expr tab: mapping drives u, suppression gives v, native sliders step aside', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`${viewer}/?sample=SC-FacePlus&debug=expressions`);
  await expect(page.locator('#sample-card[data-state="ready"][data-sample="SC-FacePlus"]')).toHaveCount(1, { timeout: 90_000 });
  const inspector = page.locator('.khrdbg-inspector');
  await expect(inspector.locator('[role="tab"][aria-selected="true"]')).toHaveText(/Expr/);
  await expect(inspector.locator('tbody tr[data-index]')).toHaveCount(9);
  await expect(inspector).toContainText('outline = u (host input), fill = v (after suppression)');
  await expect(inspector.locator('.khrdbg-edge-label')).toHaveText(['blend ×1 → 1']);
  await inspector.locator('input[aria-label="input Smile"]').fill('1');
  await expect(inspector).toContainText('Mapped inputs replace the direct native sliders');
  await expect(inspector).toContainText('= 0.50·(1 − clamp(1.00)) = 0.00');
  await expect(inspector.locator('tr[data-index="6"]')).toContainText('0.50 → 0.00');
  await expect(page.locator('.lil-gui .controller.disabled')).toHaveCount(9);
  await inspector.locator('tr[data-index="7"]').click();
  await expect(inspector).toContainText('k=6 Δ 1.000 "smile"');
  await expect(inspector).toContainText('/nodes/');
  await inspector.getByRole('button', { name: 'Back to direct sliders' }).click();
  await expect(page.locator('.lil-gui .controller.disabled')).toHaveCount(0);
  await expect(inspector.locator('tr[data-index="7"]')).toContainText('0.00');
  expect(errors).toEqual([]);
});

test('turning Debug off while a mapping set drives the expressions hands control back to the sliders', async ({ page }) => {
  await page.goto(`${viewer}/?sample=SC-FacePlus&debug=expressions`);
  await expect(page.locator('#sample-card[data-state="ready"][data-sample="SC-FacePlus"]')).toHaveCount(1, { timeout: 90_000 });
  const inspector = page.locator('.khrdbg-inspector');
  await inspector.locator('input[aria-label="input Smile"]').fill('1');
  await expect(page.locator('.lil-gui .controller.disabled')).toHaveCount(9);
  await page.locator('canvas').click({ position: { x: 600, y: 400 } });
  await page.keyboard.press('d');
  await expect(inspector).toBeHidden();
  await expect(page.locator('.lil-gui .controller.disabled')).toHaveCount(0);
  await page.keyboard.press('d');
  await expect(inspector.locator('tr[data-index="7"]')).toContainText('0.00');
  await expect(inspector.locator('tr[data-index="6"]')).toContainText('0.00');
  await expect(inspector.getByText('Mapped inputs replace the direct native sliders')).toBeHidden();
});

test('Bindings in the viewport highlight what the selected expression moves', async ({ page }) => {
  await page.goto(`${viewer}/?sample=SC-FacePlus&debug=expressions`);
  await expect(page.locator('#sample-card[data-state="ready"][data-sample="SC-FacePlus"]')).toHaveCount(1, { timeout: 90_000 });
  const inspector = page.locator('.khrdbg-inspector');
  await inspector.getByRole('button', { name: 'Bindings in the viewport' }).click();
  const labels = page.locator('#css2d-element .khrdbg-label');
  await expect(labels.filter({ hasText: '[0] morph' })).toHaveCount(1);
  await expect(labels.filter({ hasText: '[0] joint' })).toHaveCount(1);
  await inspector.locator('tr[data-index="8"]').click();
  await expect(labels.filter({ hasText: '[8] texture' })).toHaveCount(1);
  await expect(labels.filter({ hasText: '[0]' })).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).khrViewer.scene.getObjectByName('khrdbg-bindings') != null)).toBe(true);
});

test('a suppressed driver shows u → v on one line with its bar', async ({ page }) => {
  await page.goto(`${viewer}/?sample=SC-FacePlus&debug=expressions`);
  await expect(page.locator('#sample-card[data-state="ready"][data-sample="SC-FacePlus"]')).toHaveCount(1, { timeout: 90_000 });
  const inputs = page.locator('.lil-gui .title', { hasText: 'Expressions' }).locator('..').locator('.controller.number input');
  for (let i = 0; i < await inputs.count(); i++) { await inputs.nth(i).fill('1'); await inputs.nth(i).press('Enter'); }
  // Long expression names, as in pubchar, leave the bar column narrow.
  await page.addStyleTag({ content: '.khrdbg-name { min-width: 200px; }' });
  const arrows = page.locator('.khrdbg-inspector .khrdbg-bar-num', { hasText: '→' });
  await expect(arrows.first()).toBeVisible();
  const offLine = await arrows.evaluateAll((nodes) => nodes.filter((node) => {
    const bar = node.previousElementSibling!.getBoundingClientRect(), num = node.getBoundingClientRect();
    return num.top >= bar.bottom || num.left < bar.right;
  }).length);
  expect(offLine).toBe(0);
});
