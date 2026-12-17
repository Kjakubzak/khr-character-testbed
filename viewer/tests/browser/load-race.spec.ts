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

test('a newer pick wins over a load released just before it', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', (error) => errors.push(error.message));
  let release!: () => void;
  const held = new Promise<void>((resolve) => { release = resolve; });
  // Only the bundled example's bytes, not the module import of its URL.
  await page.route((url) => url.pathname.endsWith('/khr-character-example.glb') && url.search === '', async (route) => { await held; await route.continue(); });
  await page.goto(`${viewer}/?sample=SC-Face&debug=file`);
  await ready(page, 'SC-Face');
  await page.locator('#sample-select').selectOption('hero');
  await expect(page.locator('#sample-status')).toContainText('Loading');
  release();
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

test('a file dropped while the first sample is still downloading replaces it', async ({ page }) => {
  await page.route('**/samples/cc0/SC-Face.glb', async (route) => { await new Promise((r) => setTimeout(r, 6000)); await route.continue().catch(() => {}); });
  await page.goto(`${viewer}/?sample=SC-Face&debug=file`);
  await expect(page.locator('#sample-card[data-state="loading"]')).toHaveCount(1, { timeout: 30_000 });
  await expect.poll(() => page.evaluate(() => (window as any).khrViewer?.frames ?? 0), { timeout: 20_000 }).toBeGreaterThan(2);
  await page.evaluate(async () => {
    const bytes = await (await fetch('/samples/cc0/SC-Body.glb')).arrayBuffer();
    const data = new DataTransfer();
    data.items.add(new File([bytes], 'SC-Body.glb'));
    window.dispatchEvent(new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }));
  });
  await ready(page, 'SC-Body');
  await page.waitForTimeout(7000);
  await expectOnly(page, 'SC-Body', 'SC-Body.glb');
});
