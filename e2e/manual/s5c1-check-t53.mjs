// Sprint 5 サイクル1 動作確認（tester・この回に新しく書いた確かめ用のスクリプト その4）。T5-3-30。
// 画面から申請 → DB でその申請の行を消す → 画面の「申請を取り消す」→ 404 の後の詳細と探した結果。
// DB への接続は compose が渡す環境変数（DATABASE_URL・PGPASSWORD）を pg がそのまま読む。値は表示しない。
// 使い方: docker compose run --rm --entrypoint node e2e e2e/manual/s5c1-check-t53.mjs <幅> <高さ> <画素比> <携帯 1|0>
import { createRequire } from 'node:module';
import { chromium } from '@playwright/test';

const require = createRequire('/app/packages/api/package.json');
const pg = require('pg');
const [W, H, DPR, MOB] = process.argv.slice(2);
const mobile = MOB === '1';
const TAG = `t53-${W}x${H}`;
const problems = [];
const responses = [];
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: Number(W), height: Number(H) }, deviceScaleFactor: Number(DPR), isMobile: mobile, hasTouch: mobile });
const page = await context.newPage();
page.on('console', (m) => {
  if (m.type() === 'error' && !m.text().includes('status of 401') && !m.text().includes('status of 404')) problems.push(`console: ${m.text().slice(0, 200)}`);
});
page.on('pageerror', (e) => problems.push(`pageerror: ${String(e).slice(0, 200)}`));
page.on('requestfailed', (r) => problems.push(`requestfailed: ${r.url()}`));
page.on('response', (r) => {
  const u = new URL(r.url());
  if (u.pathname.startsWith('/api/v1') && r.request().method() !== 'OPTIONS') responses.push(`${r.status()} ${r.request().method()} ${u.pathname.replace(/[0-9a-f-]{36}/g, '<id>')}`);
  if (u.pathname.startsWith('/api/v1') && r.status() >= 500) problems.push(`5xx: ${r.status()} ${u.pathname}`);
});
const press = (loc) => (mobile ? loc.tap() : loc.click());
const shot = (n) => page.screenshot({ path: `/app/docs/sprints/img/sprint-5-C1-${TAG}-${n}.png` });
const tab = async (name) => {
  if (!mobile) return;
  await press(page.getByRole('navigation', { name: '画面の切り替え' }).getByRole('button', { name: new RegExp(`^${name}`) }));
  await page.waitForTimeout(300);
};
try {
  await page.goto('http://web:5173');
  await page.getByLabel('名前・所属で絞り込む').fill('山田');
  await press(page.locator('.login-card').getByRole('button', { name: /^山田 太郎/ }));
  await page.locator('#graph-center-title').filter({ hasText: '中心: 山田 太郎（あなた）' }).waitFor();
  await tab('探す・一覧');
  const form = page.getByRole('search');
  const filter = form.locator('details.search-filter');
  if ((await filter.getAttribute('open')) === null) await press(filter.locator('summary'));
  await form.getByRole('checkbox', { name: 'データ分析' }).check();
  await press(form.getByRole('button', { name: '探す', exact: true }));
  const list = page.locator('ul[aria-labelledby="search-peers-title"]');
  const row = list.getByRole('button', { name: /^佐藤 花子/ });
  await row.waitFor();
  await press(row);
  const connect = page.locator('#detail section.connect');
  await press(connect.getByRole('button', { name: 'つながりを申請する' }));
  await connect.getByLabel(/^メッセージ/).fill('404 の確かめです。');
  await press(connect.getByRole('button', { name: '申請を送る' }));
  await connect.getByRole('button', { name: '申請を取り消す' }).waitFor();
  await tab('探す・一覧');
  const marked = (await row.innerText()).includes('申請中');
  console.log(`${marked ? 'OK ' : 'NG '} 申請の後、探した結果の佐藤 花子に「申請中」`);
  await tab('つながり');
  // DB でその申請の行を消す（checklist の手順 2 と同じ条件）
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  const del = await client.query(
    "delete from connection_requests where status = 'pending' and from_peer_id = (select id from peers where name = '山田 太郎') and to_peer_id = (select id from peers where name = '佐藤 花子')",
  );
  await client.end();
  console.log(`INFO 消した行の数 ${del.rowCount}`);
  responses.length = 0;
  await press(connect.getByRole('button', { name: '申請を取り消す' }));
  await page.waitForTimeout(2500);
  const detailText = (await page.locator('#detail').innerText()).replace(/\s+/g, ' ');
  const msgOk = detailText.includes('指定された申請が見つかりません');
  const reqBtn = await connect.getByRole('button', { name: 'つながりを申請する' }).isVisible();
  const focus = await page.evaluate(() => {
    const a = document.activeElement;
    return a ? `${a.tagName.toLowerCase()}${a.id ? '#' + a.id : ''}${a.className ? '.' + String(a.className).split(' ')[0] : ''}` : 'none';
  });
  const st = await page.evaluate(() => document.scrollingElement.scrollTop);
  console.log(`${msgOk && reqBtn ? 'OK ' : 'NG '} 404: 文言=${msgOk} つながりを申請する=${reqBtn} フォーカス=${focus} scrollTop=${st}`);
  console.log(`INFO 押した後の要求 ${JSON.stringify(responses)}`);
  await shot('after-404');
  await tab('探す・一覧');
  await page.waitForTimeout(500);
  const rowText = (await row.innerText()).replace(/\s+/g, ' ');
  const still = rowText.includes('申請中');
  console.log(`${!still ? 'OK ' : 'NG '} 探した結果の佐藤 花子から「申請中」が消える 行=${rowText}`);
  await shot('after-404-search');
} catch (e) {
  console.log(`NG スクリプトの途中で失敗 ${String(e).slice(0, 400)}`);
  await shot('zz-error').catch(() => {});
}
console.log(`${problems.length === 0 ? 'OK ' : 'NG '} 毎回の確かめ（404 の行と /me の 401 は除く） ${JSON.stringify(problems)}`);
await context.close();
await browser.close();
