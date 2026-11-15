// Sprint 5 サイクル1 動作確認（tester・この回に新しく書いた確かめ用のスクリプト その5）。幅をまたいだ時の図の位置。
// 中心の点の位置とキャンバスの真ん中の差・拡大率を数だけで読む（checklist §0）。
// 使い方: docker compose run --rm --entrypoint node e2e e2e/manual/s5c1-check-cross.mjs <場面 plain|select|tabme>
import { chromium } from '@playwright/test';

const SCENE = process.argv[2] ?? 'plain';
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, hasTouch: true });
const page = await context.newPage();
const problems = [];
page.on('pageerror', (e) => problems.push(String(e).slice(0, 200)));
page.on('console', (m) => {
  if (m.type() === 'error' && !m.text().includes('status of 401')) problems.push(m.text().slice(0, 200));
});
async function state(label) {
  const v = await page.evaluate(() => {
    const c = document.querySelector('.graph-canvas');
    const cy = c._cyreg.cy;
    const center = cy.nodes().toArray().find((n) => n.data('isCenter'));
    const p = center.renderedPosition();
    const bb = cy.nodes().renderedBoundingBox({ includeLabels: false });
    return {
      canvas: `${c.clientWidth}x${c.clientHeight}`,
      zoom: Math.round(cy.zoom() * 1000) / 1000,
      centerDx: Math.round(p.x - c.clientWidth / 2),
      centerDy: Math.round(p.y - c.clientHeight / 2),
      graphBox: { x1: Math.round(bb.x1), y1: Math.round(bb.y1), x2: Math.round(bb.x2), y2: Math.round(bb.y2) },
    };
  });
  console.log(`${label} ${JSON.stringify(v)}`);
}
await page.goto('http://web:5173');
await page.getByLabel('名前・所属で絞り込む').fill('山田');
await page.locator('.login-card').getByRole('button', { name: /^山田 太郎/ }).click();
await page.locator('#graph-center-title').filter({ hasText: '中心: 山田 太郎（あなた）' }).waitFor();
await page.waitForTimeout(1500);
await state('375 ログイン直後');
const tabs = page.getByRole('navigation', { name: '画面の切り替え' });
if (SCENE === 'select') {
  await tabs.getByRole('button', { name: /^探す/ }).click();
  const list = page.locator('details.graph-people');
  if ((await list.getAttribute('open')) === null) await list.locator('summary').click();
  await list.getByRole('button', { name: /^坂本 航/ }).click();
  await page.waitForTimeout(2000);
  await state('375 坂本 航を一覧から選んだ後（シートが開く）');
}
if (SCENE === 'tabme') {
  await tabs.getByRole('button', { name: '自分' }).click();
  await page.waitForTimeout(500);
}
await page.setViewportSize({ width: 1280, height: 800 });
await page.waitForTimeout(1500);
await state('1280 へ広げた後');
await page.setViewportSize({ width: 375, height: 812 });
await page.waitForTimeout(1500);
await state('375 へ戻した後');
await page.setViewportSize({ width: 1280, height: 800 });
await page.reload();
await page.locator('#graph-center-title').waitFor();
await page.waitForTimeout(2000);
await state('1280 で読み直し');
console.log(`problems ${JSON.stringify(problems)}`);
await browser.close();
