import { test, expect, type Page } from '@playwright/test';

const viewer = 'http://127.0.0.1:5186';
const ready = (page: Page, id: string) => expect(page.locator(`#sample-card[data-state="ready"][data-sample="${id}"]`)).toHaveCount(1, { timeout: 90_000 });
const playing = (page: Page) => page.evaluate(() => (window as any).khrViewer.vrmAnimation);
const roots = (page: Page) => page.evaluate(() => (window as any).khrViewer.scene.children
  .filter((child: any) => child.userData.khrViewerFile != null).map((child: any) => child.userData.khrViewerFile));
const vrmAnimationSelect = (page: Page) => page.locator('.lil-gui .controller.option', { hasText: 'vrmAnimation' }).locator('select');

async function dropFile(page: Page, path: string, name: string) {
  await page.evaluate(async ([path, name]) => {
    const bytes = await (await fetch(path)).arrayBuffer();
    const data = new DataTransfer();
    data.items.add(new File([bytes], name));
    window.dispatchEvent(new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }));
  }, [path, name]);
}

test('picking smartphone and then none leaves nothing playing, even when the clip arrives late', async ({ page }) => {
  let release!: () => void;
  const held = new Promise<void>((resolve) => { release = resolve; });
  // Only the clip fetch, not the module import of its URL.
  await page.route((url) => url.pathname.endsWith('/smartphone.vrma') && url.search === '', async (route) => { await held; await route.continue(); });
  await page.goto(`${viewer}/?sample=proxy`);
  await ready(page, 'proxy');
  await vrmAnimationSelect(page).selectOption('smartphone');
  await vrmAnimationSelect(page).selectOption('none');
  release();
  await page.waitForTimeout(3000);
  expect(await playing(page)).toBeNull();
  await expect(page.locator('#credits')).not.toContainText('Motion source');
  await vrmAnimationSelect(page).selectOption('smartphone');
  await expect.poll(() => playing(page), { timeout: 30_000 }).toBe('smartphone');
  await expect(page.locator('#credits')).toContainText('Motion source');
});

test('dropping a VRM animation during a sample download leaves that download alone', async ({ page }) => {
  await page.route('**/samples/cc0/proxy.glb', async (route) => { await new Promise((r) => setTimeout(r, 4000)); await route.continue().catch(() => {}); });
  await page.goto(`${viewer}/?sample=SC-Body&debug=skeleton`);
  await ready(page, 'SC-Body');
  await page.locator('#sample-select').selectOption('proxy');
  await expect(page.locator('#sample-status')).toContainText('Loading');
  await dropFile(page, '/src/assets/smartphone.vrma', 'dance.vrma');
  await expect(page.locator('#sample-card')).toHaveAttribute('data-state', 'loading');
  await ready(page, 'proxy');
  expect(await roots(page)).toEqual(['proxy.glb']);
  await expect.poll(() => playing(page)).toBe('dance.vrma');
  await expect(page.locator('#credits')).toContainText('Motion: dance.vrma, provenance unknown');
  await expect(page.locator('.khrdbg-chain')).toContainText('Playing dance.vrma');
});
