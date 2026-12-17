import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';

const viewer = 'http://127.0.0.1:5186';
const ready = (page: Page, id?: string) => expect(page.locator(id ? `#sample-card[data-state="ready"][data-sample="${id}"]` : '#sample-card[data-state="ready"]')).toHaveCount(1, { timeout: 90_000 });

test('the picker loads SC-FacePlus, verifies it and credits it', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(viewer);
  await ready(page, 'hero');
  await expect(page.locator('#credits')).toContainText('VRoid Studio model by 0b5vr');
  await page.locator('#sample-select').selectOption('SC-FacePlus');
  await ready(page, 'SC-FacePlus');
  await expect(page.locator('#sample-status')).toContainText('SHA-256 matches');
  await expect(page.locator('#credits')).toContainText('Synthetic fixture (CC0)');
  await expect(page.locator('#sample-chips')).toContainText('expression 9');
  await expect(page.locator('#sample-chips')).toContainText('mapping demo_v1');
  await expect(page).toHaveURL(/[?&]sample=SC-FacePlus/);
  await expect(page.getByText('Expressions', { exact: true }).first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('?sample= loads on start; the goblin is not listed without ?samples=all', async ({ page }) => {
  await page.goto(`${viewer}/?sample=proxy`);
  await ready(page, 'proxy');
  await expect(page.locator('#sample-select')).toHaveValue('proxy');
  await expect(page.locator('#credits')).toContainText('Procedural proxy (CC0)');
  await page.locator('#credits summary').click();
  await expect(page.locator('#credits')).toContainText('Motion: The 100STYLE Dataset - Ian Mason, CC BY 4.0');
  await expect(page.locator('#sample-select option[value="goblin"]')).toHaveCount(0);
  await page.goto(`${viewer}/?samples=all`);
  await ready(page, 'hero');
  await expect(page.locator('#sample-select option[value="goblin"]')).toHaveCount(1);
});

test('the motion credit appears only while a credited clip plays', async ({ page }) => {
  await page.goto(`${viewer}/?sample=proxy`);
  await ready(page, 'proxy');
  const footerLines = page.locator('#credits .credits-motion');
  await expect(footerLines).toHaveCount(0);
  await page.locator('#clip-select').selectOption({ label: '#1 Neutral_ID' });
  await expect(footerLines).toHaveText(['Motion: The 100STYLE Dataset - Ian Mason, CC BY 4.0 (trimmed, resampled, retargeted)']);
  await page.locator('#clip-select').selectOption('');
  await expect(footerLines).toHaveCount(0);
});

test('a dropped file whose hash matches the catalogue gets its credit', async ({ page }) => {
  await page.goto(viewer);
  await ready(page, 'hero');
  const bytes = fs.readFileSync(new URL('../../public/samples/cc0/SC-Body.glb', import.meta.url)).toString('base64');
  await page.evaluate(async (base64) => {
    const data = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const transfer = new DataTransfer();
    transfer.items.add(new File([data], 'renamed.glb'));
    window.dispatchEvent(new DragEvent('drop', { dataTransfer: transfer, cancelable: true }));
  }, bytes);
  await ready(page, 'SC-Body');
  await expect(page.locator('#sample-status')).toContainText('matches catalogue entry SC-Body');
  await expect(page.locator('#credits')).toContainText('Synthetic fixture (CC0)');
});

test('a large sample with no local copy is marked as a Git LFS download and is not fetched on page load', async ({ page }) => {
  const remote: string[] = [];
  await page.route('**/samples/large/pubchar.glb', (route) => route.fulfill({ status: 404 }));
  await page.route('https://media.githubusercontent.com/**', (route) => { remote.push(route.request().url()); return route.abort(); });
  await page.goto(viewer);
  await ready(page, 'hero');
  await expect(page.locator('#sample-select option[value="pubchar"]')).toContainText('downloads');
  await expect(page.locator('#sample-select option[value="pubchar"]')).toHaveAttribute('title', "downloads 34.1 MB from the testbed's Git LFS");
  expect(remote).toEqual([]);
});

test('the default option text is not cut off', async ({ page }) => {
  await page.goto(viewer);
  await ready(page, 'hero');
  expect(await page.locator('#sample-select').evaluate((select: HTMLSelectElement) => {
    const probe = document.createElement('span'); probe.style.font = getComputedStyle(select).font;
    probe.textContent = select.selectedOptions[0].textContent; document.body.append(probe);
    const width = probe.getBoundingClientRect().width; probe.remove();
    return width <= select.clientWidth - 38;
  })).toBe(true);
});

test('a conformance fixture loads from the picker with its credit', async ({ page }) => {
  await page.goto(viewer);
  await ready(page, 'hero');
  await expect(page.locator('#sample-select optgroup[label="Conformance (CC0)"] option')).toHaveCount(12);
  await page.locator('#sample-select').selectOption('conformance/SUP-Overlap');
  await ready(page, 'conformance/SUP-Overlap');
  await expect(page.locator('#sample-status')).toContainText('SHA-256 matches');
  await expect(page.locator('#credits')).toContainText('Conformance fixture (CC0)');
  await expect(page.locator('#sample-chips')).toContainText('expression');
});
