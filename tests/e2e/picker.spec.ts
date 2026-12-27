import { expect, test } from '@playwright/test';
import { toneWav } from '../support/tone';

const song = (name: string, bpm: number, hz: number) => ({ name, mimeType: 'audio/wav', buffer: toneWav(20, bpm, hz) });

for (const width of [1440, 390]) {
  test(`every way to choose a song on / opens the file picker at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    const boxes = page.locator('label', { hasText: 'Choose a song' });
    await expect(boxes).toHaveCount(2);
    for (const i of [0, 1]) {
      const size = (await boxes.nth(i).boundingBox())!;
      expect(size.height).toBeGreaterThan(80);
      for (const spot of [{ x: 8, y: 8 }, { x: size.width / 2, y: size.height / 2 }, { x: size.width - 8, y: size.height - 8 }]) {
        const chooser = page.waitForEvent('filechooser', { timeout: 3000 });
        await boxes.nth(i).click({ position: spot });
        await chooser;
      }
    }
    const chooser = page.waitForEvent('filechooser');
    await page.getByLabel('Song for Track A').focus();
    await page.keyboard.press('Enter');
    await chooser;
  });
}

test('a song can be dropped on /, swapped and reset', async ({ page }) => {
  await page.goto('/');
  const drop = async (name: string, type: string) => {
    const data = await page.evaluateHandle(([bytes, n, t]) => { const d = new DataTransfer(); d.items.add(new File([Uint8Array.from(bytes as number[])], n as string, { type: t as string })); return d; }, [[...toneWav(8, 120, 220)], name, type] as const);
    await page.locator('label', { hasText: 'Choose a' }).first().dispatchEvent('drop', { dataTransfer: data });
  };
  await drop('notes.txt', 'text/plain');
  await expect(page.getByText('notes.txt is not a song')).toBeVisible();
  await drop('dropped.wav', 'audio/wav');
  await expect(page.getByRole('button', { name: 'Play A' })).toBeEnabled({ timeout: 20_000 });
  await page.getByLabel('Song for Track A').setInputFiles(song('second.wav', 126, 262));
  await expect(page.getByText('second.wav')).toBeVisible();
  await page.getByRole('button', { name: 'Reset' }).click();
  await expect(page.locator('label', { hasText: 'Choose a song' })).toHaveCount(2);
});

test('the three pages link to each other', async ({ page }) => {
  await page.goto('/');
  for (const [name, path] of [['Manual mix', '/manual'], ['Studio', '/studio'], ['Quick mix', '/']]) {
    await page.getByRole('navigation', { name: 'Pages' }).getByRole('link', { name }).click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
  }
});
