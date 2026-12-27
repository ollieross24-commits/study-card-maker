import { test, expect } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';

const errors = [];
test.beforeEach(async ({ page, context }) => {
  errors.length = 0;
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('dialog', (d) => errors.push(`dialog: ${d.message()}`));
  context.on('request', (r) => {
    if (!/^(blob:|data:|http:\/\/localhost:4179\/)/.test(r.url())) errors.push(`outside request: ${r.url()}`);
  });
  await page.goto('./');
});
test.afterEach(() => expect(errors).toEqual([]));

const nav = (page, name) => page.getByRole('navigation').getByRole('button', { name }).click();
const press = (page, name) => page.getByRole('button', { name, exact: true }).click();
const status = (page) => page.getByRole('status');
const field = (page, label) => page.getByLabel(label, { exact: true });
const stored = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('study-card-maker')));

async function makeDrafts(page, notes) {
  await nav(page, 'Notes');
  await field(page, 'Your notes').fill(notes);
  await press(page, 'Make draft cards');
}
async function newCard(page, { example, question, answer }, how = 'Approve and save') {
  await nav(page, 'Cards');
  await press(page, 'Write a new card');
  await field(page, 'Worked example').fill(example);
  await field(page, 'Practice question').fill(question);
  await field(page, 'Answer').fill(answer);
  await press(page, how);
}

test('notes to drafts, review, study in order, schedule survives reload', async ({ page }) => {
  await press(page, 'Put sample notes in the box');
  await press(page, 'Make draft cards');
  await expect(status(page)).toContainText('Made 3 drafts.');
  await nav(page, 'Study');
  await expect(page.locator('#due-count')).toContainText('No ready cards yet');

  await nav(page, 'Cards');
  await press(page, 'Review card: What does “Perimeter” mean?');
  await expect(field(page, 'Worked example')).toBeFocused();
  await press(page, 'Approve and save');
  await expect(field(page, 'Worked example')).toHaveAccessibleDescription('Write a worked example first. The app does not make one up.');
  await field(page, 'Worked example').fill('A 2 by 3 rectangle: 2 + 3 + 2 + 3 = 10.');
  await press(page, 'Approve and save');
  await expect(status(page)).toContainText('Card approved');

  await nav(page, 'Study');
  const area = page.locator('#study-area');
  await expect(area).toContainText('A 2 by 3 rectangle');
  await expect(area).not.toContainText('What does');
  await press(page, 'Show the practice question');
  await expect(area).toContainText('What does “Perimeter” mean?');
  await expect(area).not.toContainText('distance all the way');
  await press(page, 'Show the answer');
  await expect(area).toContainText('distance all the way');
  await press(page, 'Got it');
  await expect(status(page)).toContainText('Moved to box 2. It comes back in 2 days.');
  await page.reload();
  await nav(page, 'Study');
  await expect(page.locator('#due-count')).toContainText('Nothing left for today');
  expect((await stored(page)).cards.filter((c) => c.ready)).toHaveLength(1);
});

test('a missed card waits behind the others and comes back', async ({ page }) => {
  await newCard(page, { example: 'e1', question: 'first?', answer: 'a1' });
  await newCard(page, { example: 'e2', question: 'second?', answer: 'a2' });
  await nav(page, 'Study');
  await press(page, 'Show the practice question');
  await press(page, 'Show the answer');
  await press(page, 'Again');
  await expect(page.locator('#study-area')).toContainText('e2');
  await press(page, 'Show the practice question');
  await press(page, 'Show the answer');
  await press(page, 'Got it');
  await expect(page.locator('#study-area')).toContainText('e1');
});

test('unused lines are shown and pasted HTML stays text', async ({ page }) => {
  await makeDrafts(page, 'a loose sentence\n<img src=x onerror=alert(1)>: <b>bold</b>');
  await expect(page.locator('#unused-list li')).toHaveText(['Line 1: a loose sentence']);
  await nav(page, 'Cards');
  await expect(page.locator('#draft-list h3')).toContainText('<img src=x');
  await expect(page.locator('#draft-list img, #draft-list b')).toHaveCount(0);
});

test('delete with undo, backup and restore', async ({ page }) => {
  await newCard(page, { example: 'e', question: 'keep me?', answer: 'a' });
  const [file] = await Promise.all([page.waitForEvent('download'), nav(page, 'Backup').then(() => press(page, 'Save backup file'))]);
  const path = test.info().outputPath('backup.json');
  await writeFile(path, await readFile(await file.path()));

  await nav(page, 'Cards');
  await press(page, 'Delete card: keep me?');
  await expect(page.locator('#ready-list li')).toHaveCount(0);
  await press(page, 'Undo');
  await expect(page.locator('#ready-list li')).toHaveCount(1);
  await press(page, 'Delete card: keep me?');

  await nav(page, 'Backup');
  await field(page, 'Restore from backup').setInputFiles(path);
  await press(page, 'Yes, replace it');
  await nav(page, 'Cards');
  await expect(page.locator('#ready-list li')).toHaveCount(1);
});

test('damaged data is kept and nothing overwrites it', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('study-card-maker', '{broken'));
  await page.reload();
  await expect(page.getByRole('alert')).toContainText('could not be read');
  await makeDrafts(page, 'A: b');
  await expect(status(page)).toContainText('NOT SAVED');
  expect(await page.evaluate(() => localStorage.getItem('study-card-maker'))).toBe('{broken');
});

test('print shows examples before questions and answers last', async ({ page }) => {
  await newCard(page, { example: 'EXAMPLE', question: 'QUESTION', answer: 'ANSWER' });
  await page.evaluate(() => dispatchEvent(new Event('beforeprint')));
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('header')).toBeHidden();
  const text = await page.locator('#print-area').innerText();
  expect(text.indexOf('EXAMPLE')).toBeLessThan(text.indexOf('QUESTION'));
  expect(text.indexOf('QUESTION')).toBeLessThan(text.indexOf('ANSWER'));
});

test('keyboard only, no sideways scroll on a narrow screen, works offline', async ({ page, context }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await field(page, 'Your notes').focus();
  await page.keyboard.type('Term: meaning');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(status(page)).toContainText('Made 1 draft.');
  for (const name of ['Notes', 'Cards', 'Study', 'Backup']) {
    await nav(page, name);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  }
  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true);
  await page.reload();
  await nav(page, 'Cards');
  await expect(page.locator('#draft-list li')).toHaveCount(1);
});

test('returning to the tab on a new day shows the cards now due', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-03-10T12:00') });
  await page.reload();
  await newCard(page, { example: 'e', question: 'q?', answer: 'a' });
  await nav(page, 'Study');
  await press(page, 'Show the practice question');
  await press(page, 'Show the answer');
  await press(page, 'Got it');
  await expect(page.locator('#due-count')).toContainText('Nothing left for today');
  await page.clock.setSystemTime(new Date('2026-03-12T12:00'));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.locator('#due-count')).toHaveText('1 card left for today.');
});
