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
