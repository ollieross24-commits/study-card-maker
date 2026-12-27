// Phone-size screenshots for the README, made from the sample notes.
import { spawn } from 'node:child_process';
import { chromium, devices } from '@playwright/test';

const root = new URL('..', import.meta.url);
const server = spawn(process.execPath, ['test/serve.mjs'], { cwd: root, env: { ...process.env, PORT: '4178' } });
await new Promise((resolve) => server.stdout.once('data', resolve));
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
try {
  const context = await browser.newContext({ ...devices['Pixel 7'], viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'en-CA' });
  const page = await context.newPage();
  await page.goto('http://localhost:4178/');
  const press = (name) => page.getByRole('button', { name, exact: true }).click();
  const nav = (name) => page.getByRole('navigation').getByRole('button', { name }).click();
  const shot = async (name) => {
    await page.evaluate(() => { document.activeElement.blur(); document.querySelector('#status').classList.add('empty'); scrollTo(0, 0); });
    await page.screenshot({ path: `docs/${name}.png`, fullPage: true });
  };
  await press('Put sample notes in the box');
  await press('Make draft cards');
  await shot('notes');
  await nav('Cards');
  await press('Review card: What does “Perimeter” mean?');
  await shot('review');
  await press('Cancel');
  await press('Review card: What does “Numerator” mean?');
  await press('Approve and save');
  await shot('cards');
  await nav('Study');
  await press('Show the practice question');
  await press('Show the answer');
  await shot('study');
} finally {
  await browser.close();
  server.kill();
}
