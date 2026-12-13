import { test, expect, type Page } from '@playwright/test';

const STAND = 'http://127.0.0.1:5189';
test.use({ viewport: { width: 900, height: 700 } });

async function open(page: Page, query = '') {
  await page.goto(`${STAND}/element-test.html${query}`);
  await page.waitForFunction(() => document.title === 'ready', null, { timeout: 20000 });
}

test('underPoint finds text, a margin, a link and a button', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    const p = document.querySelector('#plain p')!, t = p.firstChild as Text, range = document.createRange();
    range.setStart(t, 2); range.setEnd(t, 4); const w = range.getBoundingClientRect();
    const a = p.querySelector('a')!.getBoundingClientRect(), b = p.querySelector('button')!.getBoundingClientRect(), pr = p.getBoundingClientRect();
    const at = (x: number, y: number) => window.elTest.underPoint(x, y);
    return {
      word: at(w.left + w.width / 2, w.top + w.height / 2),
      margin: at(pr.left + 10, pr.top + 15),       // the paragraph's left padding
      below: at(pr.left + 100, pr.bottom + 20),    // under the text
      link: at(a.left + a.width / 2, a.top + a.height / 2),
      button: at(b.left + b.width / 2, b.top + b.height / 2),
    };
  });
  expect(r).toEqual({ word: 'text', margin: 'blank', below: 'blank', link: 'control', button: 'control' });
});
