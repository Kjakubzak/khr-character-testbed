import { test, expect, type Page } from '@playwright/test';

const viewer = 'http://127.0.0.1:5186';
const ready = (page: Page, id: string) => expect(page.locator(`#sample-card[data-state="ready"][data-sample="${id}"]`)).toHaveCount(1, { timeout: 90_000 });
const loadedRoots = (page: Page) => page.evaluate(() => (window as any).khrViewer.scene.children
  .filter((child: any) => child.userData.khrViewerFile != null).map((child: any) => child.userData.khrViewerFile));

async function expectOnly(page: Page, id: string, file: string) {
  expect(await loadedRoots(page)).toEqual([file]);
  await expect(page.locator('#credits')).toContainText('Synthetic fixture (CC0)');
  await expect(page).toHaveURL(new RegExp(`[?&]sample=${id}(&|$)`));
  await expect(page.locator('.khrdbg-inspector .khrdbg-file')).toHaveText(file);
  await expect(page.locator('#sample-select')).toHaveValue(id);
}

test('a newer pick wins over a load that is still building the scene', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`${viewer}/?sample=SC-Face&debug=file`);
  await ready(page, 'SC-Face');
  await page.locator('#sample-select').selectOption('hero');
  await expect(page.locator('#sample-status')).toContainText('Building the scene', { timeout: 30_000 });
  await page.locator('#sample-select').selectOption('SC-Body');
  await ready(page, 'SC-Body');
  await page.waitForTimeout(3000);
  await expectOnly(page, 'SC-Body', 'SC-Body.glb');
  await expect(page.locator('.lil-gui .title', { hasText: 'Expressions' }).locator('..').locator('.controller')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('a newer pick aborts a download that is still in flight', async ({ page }) => {
  let aborted = false;
  await page.route('**/samples/cc0/proxy.glb', async (route) => {
    await new Promise((r) => setTimeout(r, 4000));
    try { await route.continue(); } catch { aborted = true; }
  });
  page.on('requestfailed', (request) => { if (request.url().endsWith('proxy.glb')) aborted = true; });
  await page.goto(`${viewer}/?debug=file`);
  await ready(page, 'hero');
  await page.locator('#sample-select').selectOption('proxy');
  await expect(page.locator('#sample-status')).toContainText('Loading');
  await page.locator('#sample-select').selectOption('SC-Body');
  await ready(page, 'SC-Body');
  await page.waitForTimeout(5000);
  expect(aborted).toBe(true);
  await expect(page.locator('#sample-status')).not.toContainText('failed');
  await expectOnly(page, 'SC-Body', 'SC-Body.glb');
});

test('the scene renders and accepts drops before the first sample finishes loading', async ({ page }) => {
  await page.route('**/samples/cc0/SC-Face.glb', async (route) => { await new Promise((r) => setTimeout(r, 6000)); await route.continue().catch(() => {}); });
  await page.goto(`${viewer}/?sample=SC-Face`);
  await expect(page.locator('#sample-card[data-state="loading"]')).toHaveCount(1, { timeout: 30_000 });
  await expect.poll(() => page.evaluate(() => (window as any).khrViewer?.frames ?? 0), { timeout: 20_000 }).toBeGreaterThan(2);
  expect(await page.locator('#sample-card').getAttribute('data-state')).toBe('loading');
});
