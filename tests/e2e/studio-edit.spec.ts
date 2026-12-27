import { expect, test, type Page } from '@playwright/test';
import { db, kicks, peak, readWav } from '../support/wav';

const clipOf = (page: Page, name: string) => page.locator(`[data-clip][aria-label^="${name}"]`);
const beatOf = async (page: Page, name: string) => Number(await clipOf(page, name).getAttribute('data-start-beat'));

test.beforeEach(async ({ page }) => {
  await page.route('**/api/studio/**', (route) => route.abort());
  await page.goto('/studio');
  await expect(page.locator('[data-clip]')).toHaveCount(4);
});

async function exportSet(page: Page) {
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export WAV' }).click();
  return readWav(await (await download).path());
}

test('vocals of one song play in time over the drums of another', async ({ page }) => {
  // Everything here is done from the keyboard.
  await page.getByRole('button', { name: 'Add vocals verse 2 of Midnight (demo) at the playhead' }).press('Enter');
  const vocals = clipOf(page, 'Midnight (demo), Vocals');
  await expect(vocals).toHaveAttribute('data-stretch', (120 / 126).toFixed(5));
  await expect(vocals).toHaveAccessibleName(/keys match/);
  for (const layer of ['vocals', 'melody', 'bass']) await page.getByRole('button', { name: `Mute ${layer} of Sunrise (demo)` }).press('Enter');
  await vocals.press('Shift+ArrowRight');
  await vocals.press('Shift+ArrowRight');
  expect(await beatOf(page, 'Midnight (demo), Vocals')).toBe(8);

  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Stop', exact: true }).click();

  const wav = await exportSet(page);
  expect(db(peak(wav.left))).toBeLessThanOrEqual(-0.99);
  const rms = (from: number, to: number) => {
    const part = wav.left.slice(from * wav.rate, to * wav.rate);
    return db(Math.sqrt(part.reduce((s, v) => s + v * v, 0) / part.length));
  };
  // Beat 0 to 8 has neither drums nor vocals. The vocal enters at beat 8, 4 seconds in.
  expect(rms(1, 3.9)).toBeLessThan(-60);
  expect(rms(4.05, 4.4)).toBeGreaterThan(-40);
});

test('a stretched drum part lands on the beats of the set', async ({ page }) => {
  const mute = async (...layers: string[]) => {
    for (const layer of layers) await page.getByRole('button', { name: `Mute ${layer} of Sunrise (demo)` }).click();
  };
  const offBeat = (wav: Awaited<ReturnType<typeof exportSet>>) =>
    kicks(wav.left, wav.rate).map((at) => at - Math.round(at / 0.5) * 0.5);

  // Unstretched drums sit exactly on the beat, so they show the detector's own delay.
  await mute('vocals', 'melody', 'bass');
  const exact = offBeat(await exportSet(page));
  const delay = exact.sort((x, y) => x - y)[exact.length >> 1];
  await mute('drums');
  await page.getByRole('button', { name: 'Add drums chorus 3 of Midnight (demo) at the playhead' }).press('Enter');
  const stretched = offBeat(await exportSet(page));
  expect(stretched.length).toBeGreaterThanOrEqual(20);
  const errors = stretched.map((v) => Math.round((v - delay) * 1000));
  test.info().annotations.push({ type: 'kick error ms', description: `delay ${delay}, ${errors.join(' ')}` });
  for (const e of errors) expect(Math.abs(e), `errors in ms: ${errors.join(' ')}, delay ${delay}`).toBeLessThan(20);
});

test('dragging snaps, Alt does not, and undo takes one step', async ({ page }) => {
  const name = 'Sunrise (demo), Drums';
  const box = (await clipOf(page, name).boundingBox())!;
  const drag = async (dx: number, alt = false) => {
    const at = (await clipOf(page, name).boundingBox())!;
    if (alt) await page.keyboard.down('Alt');
    await page.mouse.move(at.x + 60, at.y + 30);
    await page.mouse.down();
    await page.mouse.move(at.x + 60 + dx / 2, at.y + 30);
    await page.mouse.move(at.x + 60 + dx, at.y + 30);
    await page.mouse.up();
    if (alt) await page.keyboard.up('Alt');
  };
  expect(box.width).toBeGreaterThan(200);
  await drag(43); // 8 px per beat, so 5.4 beats
  expect(await beatOf(page, name)).toBe(5);
  await drag(12, true);
  expect(await beatOf(page, name)).toBeCloseTo(6.5, 1);
  await page.keyboard.press('Meta+z');
  expect(await beatOf(page, name)).toBe(5);
  await page.keyboard.press('Meta+z');
  expect(await beatOf(page, name)).toBe(0);
  await page.keyboard.press('Meta+Shift+z');
  expect(await beatOf(page, name)).toBe(5);
});

test('parts can be dragged in from the list and out of a clip', async ({ page }) => {
  const line = (await page.getByTestId('timeline').boundingBox())!;
  await page.getByRole('button', { name: 'Add bass chorus 3 of Midnight (demo) at the playhead' }).hover();
  await page.mouse.down();
  await page.mouse.move(line.x + 132 + 16 * 8 + 2, line.y + 120, { steps: 4 });
  await page.mouse.up();
  await expect(page.locator('[data-clip]')).toHaveCount(5);
  expect(await beatOf(page, 'Midnight (demo), Bass')).toBe(16);

  await clipOf(page, 'Sunrise (demo), Vocals').getByText('chorus').hover({ position: { x: 5, y: 5 } });
  await page.mouse.down();
  await page.mouse.move(line.x + 132 + 70 * 8, line.y + 120, { steps: 4 });
  await page.mouse.up();
  await expect(page.locator('[data-clip]')).toHaveCount(6);
});

test('trimming from the keyboard, tempo, and coming back later', async ({ page }) => {
  const drums = clipOf(page, 'Sunrise (demo), Drums');
  const width = (await drums.boundingBox())!.width;
  await drums.press(',');
  await drums.press('Shift+>');
  expect((await drums.boundingBox())!.width).toBeCloseTo(width - 16, 0);
  expect(await beatOf(page, 'Sunrise (demo), Drums')).toBe(1);
  await page.getByRole('button', { name: 'Faster' }).click();
  await expect(page.getByTestId('tempo')).toHaveText('121.0 BPM');
  await page.waitForTimeout(700); // autosave
  await page.reload();
  await expect(page.getByTestId('tempo')).toHaveText('121.0 BPM');
  expect(await beatOf(page, 'Sunrise (demo), Drums')).toBe(1);
});
