import { expect, test } from '@playwright/test';

test('/studio renders', async ({ page }) => {
  await page.goto('/studio');
  await expect(page.getByRole('heading', { name: 'Personal DJ Studio' })).toBeVisible();
});
