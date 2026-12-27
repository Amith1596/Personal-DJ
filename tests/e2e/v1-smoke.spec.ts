import { expect, test } from '@playwright/test';
import { toneWav } from '../support/tone';

test('v1 at / shows the uploader and loads both tracks', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await expect(page.getByText('Track A · Fading out')).toBeVisible();
  await expect(page.getByText('Track B · Fading in')).toBeVisible();
  const files = page.locator('input[type=file]');
  await expect(files).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Preview transition' })).toBeDisabled();

  await files.nth(0).setInputFiles({ name: 'a.wav', mimeType: 'audio/wav', buffer: toneWav(20, 120, 220) });
  await files.nth(1).setInputFiles({ name: 'b.wav', mimeType: 'audio/wav', buffer: toneWav(20, 126, 262) });
  await expect(page.getByRole('button', { name: 'Play A' })).toBeEnabled({ timeout: 20_000 });
  await expect(page.getByRole('button', { name: 'Play B' })).toBeEnabled({ timeout: 20_000 });
  await expect(page.getByRole('button', { name: 'Preview transition' })).toBeEnabled();
  expect(errors).toEqual([]);
});
