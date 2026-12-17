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
