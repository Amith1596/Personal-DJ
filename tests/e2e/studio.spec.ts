import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { db, loudness, peak, readWav } from '../support/wav';

const GOLDEN = 'tests/fixtures/golden/demo.json';

async function open(page: Page) {
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(e.message));
  await page.route('**/api/studio/**', (route) => route.abort()); // never talk to a real engine
  await page.goto('/studio');
  await expect(page.getByRole('heading', { name: 'Personal DJ Studio' })).toBeVisible();
  await expect(page.locator('[data-clip]')).toHaveCount(4);
  return problems;
}

async function exportSet(page: Page) {
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export WAV' }).click();
  return readWav(await (await download).path());
}

test('the demo opens without the engine, plays and solos', async ({ page }) => {
  const problems = await open(page);
  await expect(page.getByText('The engine is not running')).toBeVisible();
  for (const layer of ['vocals', 'melody', 'bass', 'drums']) {
    const solo = page.getByRole('button', { name: `Solo ${layer} of Sunrise (demo)` });
    await solo.click();
    await expect(solo).toHaveAttribute('aria-pressed', 'true');
    if (layer === 'vocals') await page.getByRole('button', { name: 'Play', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
    await solo.click();
  }
  const head = page.getByTestId('playhead');
  const before = await head.getAttribute('style');
  await expect.poll(() => head.getAttribute('style')).not.toBe(before);
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  expect(problems).toEqual([]);
});

test('the exported demo matches the golden render', async ({ page }) => {
  await open(page);
  const wav = await exportSet(page);
  const now = { frames: wav.frames, loudness: loudness(wav.left, wav.rate) };
  if (process.env.UPDATE_GOLDEN) {
    mkdirSync('tests/fixtures/golden', { recursive: true });
    writeFileSync(GOLDEN, JSON.stringify(now) + '\n');
  }
  expect(existsSync(GOLDEN)).toBe(true);
  const golden = JSON.parse(readFileSync(GOLDEN, 'utf8')) as typeof now;
  expect(wav.header).toBe('RIFFWAVE');
  expect(wav.rate).toBe(44100);
  expect(Math.abs(wav.frames - golden.frames)).toBeLessThanOrEqual(44);
  expect(db(peak(wav.left))).toBeLessThanOrEqual(-0.99);
  now.loudness.forEach((v, i) => expect(Math.abs(v - golden.loudness[i]), `half second ${i}`).toBeLessThan(0.1));
});
