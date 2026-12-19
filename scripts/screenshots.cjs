// The CI runner provides Chrome. Keep browser tooling out of the static app.
const { chromium } = require('playwright-core');
const { mkdirSync } = require('node:fs');

async function capture() {
  mkdirSync('screenshots', { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 }, locale: 'ru-RU' });
    page.on('pageerror', error => console.error(error));
    for (const [view, heading] of Object.entries({
      overview: 'Обзор выборки', tools: 'Инструменты', articles: 'Публикации'
    })) {
      await page.goto('http://127.0.0.1:8080/#' + view);
      await page.locator('#collection-name').filter({hasText:'Arabidopsis thaliana'}).waitFor({state:'attached'});
      await page.locator('#page-title').filter({hasText:heading}).waitFor();
      await page.locator('#page-content').filter({hasText:/./}).waitFor();
      await page.screenshot({ path: 'screenshots/' + view + '.png', animations: 'disabled' });
    }
  } finally {
    await browser.close();
  }
}
capture().catch(error => { console.error(error); process.exitCode = 1; });
