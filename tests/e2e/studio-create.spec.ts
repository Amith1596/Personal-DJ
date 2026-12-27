import { expect, test, type Page } from '@playwright/test';
import { toneWav } from '../support/tone';
import { db, loudness, peak, readWav } from '../support/wav';

test.beforeEach(async ({ page }) => {
  await page.route('**/api/studio/**', (route) => route.abort());
  await page.goto('/studio');
  await expect(page.locator('[data-clip]')).toHaveCount(4);
});
const tab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true }).click();
const exported = async (page: Page) => {
  const download = page.waitForEvent('download', { timeout: 40_000 });
  await page.getByRole('button', { name: 'Export WAV' }).click();
  return readWav(await (await download).path());
};
const clear = async (page: Page) => { await page.getByRole('button', { name: 'Remove Sunrise (demo)' }).click(); await expect(page.locator('[data-clip]')).toHaveCount(0); };
const file = (name: string, bpm: number, hz: number, seconds = 40) => ({ name, mimeType: 'audio/wav', buffer: toneWav(seconds, bpm, hz) });

test('own songs work without the engine and survive a reload', async ({ page }) => {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: /Add songs/ }).click();
  await (await chooser).setFiles([file('one.wav', 120, 220), file('short.wav', 120, 330, 3)]);
  await expect(page.getByRole('status')).toContainText('added under Sounds', { timeout: 30_000 });
  await tab(page, 'Songs');
  const card = page.getByRole('region', { name: 'one', exact: true });
  await expect(card).toContainText('120.0 BPM');
  await clear(page);
  await card.getByRole('button', { name: 'Add to set' }).click();
  await expect(page.locator('[data-clip]')).toHaveCount(1);
  await page.waitForTimeout(700);
  await page.reload();
  await expect(page.locator('[data-clip]')).toHaveCount(1);
  const wav = await exported(page);
  // The song sits on a bar line, so up to one bar can come before it.
  expect(wav.frames / wav.rate).toBeGreaterThan(39.9);
  expect(wav.frames / wav.rate).toBeLessThan(42.1);
  expect(db(peak(wav.left))).toBeGreaterThan(-20);
});

test('a preset can be changed, saved, edited again and heard in the export', async ({ page }) => {
  await clear(page);
  await tab(page, 'Beats');
  await page.getByRole('button', { name: /^House/ }).click();
  await page.getByRole('button', { name: 'Kick step 2', exact: true }).click();
  await page.getByRole('button', { name: 'Play beat' }).click();
  await page.getByRole('button', { name: 'Record taps' }).click();
  const hits = page.locator('[aria-label^="Rim step"][aria-pressed=true]');
  await expect(hits).toHaveCount(0);
  await page.waitForTimeout(1500); // the audio clock needs a moment to start
  await page.getByRole('button', { name: 'Tap Rim' }).click();
  await expect(hits).toHaveCount(1);
  // Six more from the keyboard, about three steps apart. One may share a step.
  for (let i = 0; i < 6; i++) { await page.waitForTimeout(400); await page.keyboard.press('k'); }
  await expect.poll(() => hits.count()).toBeGreaterThanOrEqual(6);
  await page.getByLabel('Beat name').fill('My house');
  await page.getByRole('button', { name: 'Add beat to set' }).click();
  await expect(page.locator('[data-clip]')).toHaveCount(1);
  await page.getByRole('button', { name: 'Repeat', exact: true }).click();
  await expect(page.locator('[data-clip]')).toHaveCount(2);
  await page.getByRole('button', { name: 'Edit My house' }).click();
  await expect(page.getByRole('button', { name: 'Kick step 2', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByLabel('Paste Claude’s reply').fill('sure: {"bpm":124,"bars":2,"hits":{"bd":[0,16]}}');
  await expect(page.getByText('Claude’s version is loaded')).toBeVisible();
  await page.getByRole('button', { name: 'Update beat' }).click();
  const wav = await exported(page);
  expect(wav.frames / wav.rate).toBeCloseTo((4 * 240) / 124, 1);
  // Only a kick on each bar is left, so the half second before the next one is silent.
  expect(loudness(wav.left, wav.rate)[2]).toBeLessThan(-50);
});

test('sounds can be found, shaped and added', async ({ page }) => {
  await tab(page, 'Sounds');
  await page.getByLabel('Find a sound').fill('water');
  await page.getByRole('button', { name: 'Hear Water drop' }).click();
  await page.getByLabel('Reverb of Water drop').fill('0.9');
  await page.getByRole('button', { name: 'Add Water drop to the set' }).click();
  await expect(page.locator('[data-clip]')).toHaveCount(5);
  await expect(page.getByRole('region', { name: 'Selected clip' })).toContainText('Water drop');
  await page.getByLabel('Find a sound').fill('zzz');
  await expect(page.getByText('No sound matches')).toBeVisible();
});

test('volume, fades and cuts change what is exported', async ({ page }) => {
  await clear(page);
  await tab(page, 'Beats');
  await page.getByRole('button', { name: /^House/ }).click();
  await page.getByRole('button', { name: 'Add beat to set' }).click();
  const before = loudness((await exported(page)).left, 44100);
  await page.getByLabel('Volume').fill('-15');
  await expect(page.getByLabel('Volume')).toHaveValue('-15');
  await page.getByLabel('Length of the end').selectOption('4');
  const wav = await exported(page), after = loudness(wav.left, wav.rate);
  expect(before[0] - after[0]).toBeGreaterThan(11);
  expect(after.at(-1)!).toBeLessThan(after[0] - 6);
  await page.getByLabel('Style of the end').selectOption('echo');
  expect((await exported(page)).frames - wav.frames).toBe(3 * 44100);
});

for (const recipe of ['Blend with a bass swap', 'Drum bridge', 'Echo out, then drop', 'Breakdown']) {
  test(`transition: ${recipe}`, async ({ page }) => {
    const problems: string[] = [];
    page.on('pageerror', (e) => problems.push(e.message));
    await tab(page, 'Transitions');
    const panel = page.getByRole('region', { name: 'Transitions' });
    await expect(panel.getByText('Best fit')).toHaveCount(1);
    await panel.getByLabel('Length').selectOption('4');
    await page.getByLabel('Zoom').fill('32'); // so the change is off screen
    await panel.getByRole('button', { name: `Use ${recipe}` }).click();
    await expect(page.getByRole('button', { name: 'Stop', exact: true })).toBeVisible({ timeout: 30_000 });
    // The timeline has moved to where the change happens.
    await expect(page.getByTestId('playhead')).toBeInViewport();
    expect(await page.getByTestId('timeline').evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
    await page.getByRole('button', { name: 'Stop', exact: true }).click();
    const wav = await exported(page);
    expect(db(peak(wav.left))).toBeLessThanOrEqual(-0.99);
    // Nothing drops out for two whole seconds inside the mix.
    const loud = loudness(wav.left, wav.rate).slice(0, -8);
    expect(loud.some((_, i) => i > 3 && loud.slice(i - 4, i).every((v) => v < -45))).toBe(false);
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(page.locator('[data-clip]')).toHaveCount(4);
    expect(problems).toEqual([]);
  });
}
