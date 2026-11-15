// Sprint 5 サイクル1 動作確認（tester・この回に新しく書いた確かめ用のスクリプト）。
// S4-1-30（1〜7）・S4-1-31・T5-2-30 をスマホのまねで行う。page.evaluate は数・文字列だけを返す（checklist §0）。
// 使い方: docker compose run --rm --entrypoint node e2e e2e/manual/s5c1-check-sp.mjs <幅> <高さ> <画素比> <写しの接頭辞> [tab]
//   tab を付けると (7) で「図で見る」でなく下のタブ「つながり」を押す（T5-2-30 の 3）
import { chromium } from '@playwright/test';

const [W, H, DPR, PREFIX, MODE] = process.argv.slice(2);
const width = Number(W);
const height = Number(H);
const IMG = '/app/docs/sprints/img';
const VIDEO = '/app/.playwright-mcp/s5c1-video';
const BASE = 'http://web:5173';
const results = [];
const problems = [];

function rec(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'OK ' : 'NG '} ${name} ${detail === undefined ? '' : JSON.stringify(detail)}`);
}

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width, height },
  deviceScaleFactor: Number(DPR),
  isMobile: true,
  hasTouch: true,
  recordVideo: { dir: VIDEO, size: { width, height } },
});
const page = await context.newPage();
page.on('console', (m) => {
  if (m.type() === 'error') problems.push(`console: ${m.text().slice(0, 200)}`);
});
page.on('pageerror', (e) => problems.push(`pageerror: ${String(e).slice(0, 200)}`));
page.on('requestfailed', (r) => problems.push(`requestfailed: ${r.method()} ${r.url()} ${r.failure()?.errorText}`));
page.on('response', (r) => {
  if (r.url().includes('/api/v1') && r.status() >= 500) problems.push(`5xx: ${r.status()} ${r.url()}`);
  if (r.url().includes('/api/v1') && r.status() >= 400 && r.status() < 500) console.log(`INFO 4xx: ${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`);
});

const tabs = () => page.getByRole('navigation', { name: '画面の切り替え' });
async function tab(name) {
  const b = tabs().getByRole('button', { name: new RegExp(`^${name}`) });
  await b.tap();
  await page.waitForTimeout(300);
  return b.getAttribute('aria-current');
}
async function shot(name) {
  await page.screenshot({ path: `${IMG}/sprint-5-C1-${PREFIX}-${name}.png` });
}
async function metrics() {
  return page.evaluate(() => {
    const se = document.scrollingElement;
    const c = document.querySelector('.graph-canvas');
    const d = document.querySelector('#detail');
    const m = document.querySelector('.main-layout');
    const t = document.querySelector('#detail-title');
    const dr = d ? d.getBoundingClientRect() : null;
    return {
      scrollTop: se.scrollTop,
      scrollWidth: se.scrollWidth,
      innerWidth: window.innerWidth,
      canvasW: c ? c.clientWidth : -1,
      canvasH: c ? c.clientHeight : -1,
      detailTop: dr ? Math.round(dr.top) : null,
      detailBottom: dr ? Math.round(dr.bottom) : null,
      detailHidden: d ? d.hidden || getComputedStyle(d).visibility === 'hidden' : null,
      mainBottom: m ? Math.round(m.getBoundingClientRect().bottom) : null,
      titleTop: t ? Math.round(t.getBoundingClientRect().top) : null,
      sheet: d ? d.getAttribute('data-sheet') : null,
      presentation: d ? d.getAttribute('data-presentation') : null,
    };
  });
}
/** 名前の点の画面の座標（ページの座標）。数だけを返す */
async function pointOf(name) {
  return page.evaluate((target) => {
    const c = document.querySelector('.graph-canvas');
    const cy = c && c._cyreg && c._cyreg.cy;
    if (!cy) return null;
    const n = cy.nodes().toArray().find((x) => x.data('name') === target);
    if (!n) return null;
    const p = n.renderedPosition();
    const r = c.getBoundingClientRect();
    return { x: Math.round(r.left + p.x), y: Math.round(r.top + p.y), selected: n.hasClass('is-selected') ? 1 : 0, canvasTop: Math.round(r.top) };
  }, name);
}
async function login(name) {
  await page.getByRole('heading', { name: 'デモユーザーを選んでログイン' }).waitFor();
  await page.getByLabel('名前・所属で絞り込む').fill(name.split(' ')[0]);
  await page.locator('.login-card').getByRole('button', { name: new RegExp(`^${name}`) }).tap();
  await page.locator('#graph-center-title').filter({ hasText: `中心: ${name}（あなた）` }).waitFor();
  await page.waitForTimeout(1500);
}

try {
  await page.goto(BASE);
  // (1)
  await login('山田 太郎');
  const cur = await tabs().getByRole('button', { name: 'つながり' }).getAttribute('aria-current');
  let m = await metrics();
  rec('S4-1-30(1) つながりのタブが今のタブ', cur === 'page', { cur });
  rec('S4-1-31(6) 全画面のキャンバスの大きさ', true, { w: m.canvasW, h: m.canvasH });
  rec('S4-1-31(1)(4) ログイン直後 scrollTop=0・横スクロール無し', m.scrollTop === 0 && m.scrollWidth <= m.innerWidth, m);
  await shot('01-graph');

  // S4-1-31(5) 図の見方
  const before = { w: m.canvasW, h: m.canvasH };
  await page.locator('.graph-legend-toggle__summary').tap();
  await page.waitForTimeout(400);
  m = await metrics();
  const legendOver = await page.evaluate(() => {
    const l = document.querySelector('.graph-legend-toggle');
    const c = document.querySelector('.graph-canvas');
    const a = l.getBoundingClientRect();
    const b = c.getBoundingClientRect();
    return { legendInsideCanvas: a.top >= b.top && a.bottom <= b.bottom + 1 ? 1 : 0, open: l.open ? 1 : 0, lb: Math.round(a.bottom), cb: Math.round(b.bottom) };
  });
  rec('S4-1-31(5) 図の見方を開いてもキャンバスの大きさが同じ・図の上に重なる', m.canvasW === before.w && m.canvasH === before.h && legendOver.legendInsideCanvas === 1, { before, after: { w: m.canvasW, h: m.canvasH }, legendOver, scrollTop: m.scrollTop });
  await shot('02-legend');
  await page.locator('.graph-legend-toggle__summary').tap();
  await page.waitForTimeout(300);

  // (2) 探す
  const c2 = await tab('探す・一覧');
  const form = page.getByRole('search');
  const searchOpen = await page.locator('details').filter({ has: page.locator('summary', { hasText: '相手を探す' }) }).first().getAttribute('open');
  const filter = form.locator('details.search-filter');
  if ((await filter.getAttribute('open')) === null) await filter.locator('summary').tap();
  await form.getByRole('checkbox', { name: 'データ分析' }).check();
  await form.getByRole('button', { name: '探す', exact: true }).tap();
  const satoRow = page.locator('ul[aria-labelledby="search-peers-title"]').getByRole('button', { name: /^佐藤 花子/ });
  await satoRow.waitFor();
  const rowText = await satoRow.innerText();
  m = await metrics();
  rec('S4-1-30(2) 探す・一覧のタブ・相手を探すが開く・佐藤 花子が2次', c2 === 'page' && searchOpen !== null && rowText.includes('あなたから2次'), { c2, searchOpen, rowText: rowText.replace(/\s+/g, ' ').slice(0, 80), scrollTop: m.scrollTop });
  await shot('03-search');

  // (3) 候補を押す
  await satoRow.tap();
  await page.locator('#detail').getByRole('heading', { level: 3, name: /佐藤 花子/ }).waitFor();
  await page.waitForTimeout(1500);
  m = await metrics();
  const curTab = await tabs().getByRole('button', { name: 'つながり' }).getAttribute('aria-current');
  let pt = await pointOf('佐藤 花子');
  let center = await pointOf('山田 太郎');
  rec('S4-1-30(3) つながりのタブ・低いシート・佐藤 花子が選ばれ、シートより上に見える', curTab === 'page' && m.sheet === 'low' && pt && pt.selected === 1 && pt.y < m.detailTop && pt.y > pt.canvasTop, { curTab, sheet: m.sheet, point: pt, center, detailTop: m.detailTop, scrollTop: m.scrollTop });
  rec('S4-1-31 シートの下端が本文の下端と同じ（詳細が届いた後）', m.detailBottom === m.mainBottom, { detailBottom: m.detailBottom, mainBottom: m.mainBottom });
  await shot('04-sheet-sato');

  // (4) 申請
  const connect = page.locator('#detail section.connect');
  await connect.getByRole('button', { name: 'つながりを申請する' }).tap();
  await connect.getByLabel(/^メッセージ/).fill('動作確認です。よろしくお願いします。');
  await connect.getByRole('button', { name: '申請を送る' }).tap();
  await connect.getByRole('button', { name: '申請を取り消す' }).waitFor();
  await page.waitForTimeout(800);
  m = await metrics();
  pt = await pointOf('佐藤 花子');
  rec('S4-1-30(4) 申請を取り消すが出る・点が隠れない', pt && pt.y < m.detailTop, { point: pt, detailTop: m.detailTop, sheet: m.sheet, scrollTop: m.scrollTop });
  await shot('05-requested');
  // 広げる
  const widen = page.locator('#detail').getByRole('button', { name: '広げる' });
  if (await widen.isVisible()) {
    await widen.tap();
    await page.waitForTimeout(800);
    m = await metrics();
    pt = await pointOf('佐藤 花子');
    rec('シートを広げた後: 高いシート・選んだ点の位置', m.sheet === 'high', { sheet: m.sheet, detailTop: m.detailTop, point: pt, scrollTop: m.scrollTop });
    await shot('06-sheet-high');
    await page.locator('#detail').getByRole('button', { name: '縮める' }).tap();
    await page.waitForTimeout(800);
    m = await metrics();
    pt = await pointOf('佐藤 花子');
    rec('縮めた後: 低いシート・点が見える', m.sheet === 'low' && pt && pt.y < m.detailTop, { sheet: m.sheet, detailTop: m.detailTop, point: pt });
  } else {
    rec('「広げる」が出ていない（中身が収まる）', true, {});
  }

  // (5) ログアウト → 佐藤 花子
  const c5 = await tab('自分');
  m = await metrics();
  await shot('07-me');
  await page.locator('section.me-pane').getByRole('button', { name: 'ログアウト' }).tap();
  await login('佐藤 花子');
  const nb = tabs().getByRole('button', { name: /^お知らせ/ });
  const nbName = await nb.getAttribute('aria-label');
  rec('S4-1-30(5) お知らせ（未読 1件）', nbName === 'お知らせ（未読 1件）', { c5, nbName, scrollTopMe: m.scrollTop });

  // (6) お知らせ → 承認
  await nb.tap();
  await page.locator('#detail-title').filter({ hasText: 'お知らせ' }).waitFor();
  await page.waitForTimeout(300);
  m = await metrics();
  rec('S4-1-31(3) お知らせの直後 見出しがパネルの上から40px以内・scrollTop=0', m.titleTop - m.detailTop <= 40 && m.scrollTop === 0, { titleTop: m.titleTop, detailTop: m.detailTop, scrollTop: m.scrollTop });
  await shot('08-notices');
  const item = page.locator('li.notice', { hasText: '山田 太郎さんから、つながりの申請が届きました。' });
  await item.getByRole('button', { name: '承認する' }).tap();
  await item.filter({ hasText: '山田 太郎さんとつながりました。' }).waitFor();
  const seeBtn = item.getByRole('button', { name: '図で見る' });
  rec('S4-1-30(6) 承認・図で見る', await seeBtn.isVisible(), {});
  await shot('09-accepted');

  // (7) 脈打ちを数える仕掛け（ページの中に数だけを持つ）
  await page.evaluate(() => {
    const w = window;
    w.__s5pulse = { rises: 0, last: 0, samples: 0 };
    w.__s5timer = setInterval(() => {
      const c = document.querySelector('.graph-canvas');
      const cy = c && c._cyreg && c._cyreg.cy;
      if (!cy) return;
      const n = cy.edges('.is-pulse').length;
      if (n > 0 && w.__s5pulse.last === 0) w.__s5pulse.rises += 1;
      w.__s5pulse.last = n;
      w.__s5pulse.samples += 1;
    }, 25);
  });
  if (MODE === 'tab') await tab('つながり');
  else await seeBtn.tap();
  await page.waitForTimeout(4500);
  const pulse = await page.evaluate(() => ({ rises: window.__s5pulse.rises, samples: window.__s5pulse.samples }));
  m = await metrics();
  const c7 = await tabs().getByRole('button', { name: 'つながり' }).getAttribute('aria-current');
  rec(`T5-2-30 ${MODE === 'tab' ? '下のタブ' : '図で見る'}で3回脈打つ・scrollTop=0`, pulse.rises === 3 && m.scrollTop === 0 && c7 === 'page', { pulse, scrollTop: m.scrollTop, c7 });
  await shot('10-pulse');
  // 自分の詳細を見る（シートの高さ・読み込み中）
  await tab('自分');
  await page.route('**/api/v1/peers/*', async (route) => {
    if (route.request().method() === 'GET' && !route.request().url().includes('/network')) await new Promise((r) => setTimeout(r, 2000));
    await route.continue();
  });
  await page.locator('section.me-pane').getByRole('button', { name: '自分の詳細を見る' }).tap();
  await page.waitForTimeout(500);
  m = await metrics();
  const loading = await page.locator('#detail').innerText();
  rec('S4-1-31(2) 読み込み中のシートの下端=本文の下端・上端は中身で決まる', m.detailBottom === m.mainBottom, { detailTop: m.detailTop, detailBottom: m.detailBottom, mainBottom: m.mainBottom, scrollTop: m.scrollTop, text: loading.replace(/\s+/g, ' ').slice(0, 60) });
  await shot('11-loading-sheet');
  await page.waitForTimeout(2500);
  m = await metrics();
  rec('自分の詳細が届いた後のシート', m.detailBottom === m.mainBottom, { detailTop: m.detailTop, sheet: m.sheet, scrollTop: m.scrollTop });
  await shot('12-self-detail');
  await page.unroute('**/api/v1/peers/*');
  // ピアグループを作る
  await tab('自分');
  await page.locator('section.me-pane').getByRole('button', { name: 'ピアグループを作る' }).tap();
  await page.locator('#detail-title').filter({ hasText: 'ピアグループを作る' }).waitFor();
  await page.waitForTimeout(300);
  m = await metrics();
  rec('S4-1-31(3) 作るの直後 見出しがパネルの上から40px以内・scrollTop=0', m.titleTop - m.detailTop <= 40 && m.scrollTop === 0, { titleTop: m.titleTop, detailTop: m.detailTop, scrollTop: m.scrollTop });
  await shot('13-create');
} catch (e) {
  rec('スクリプトの途中で失敗', false, String(e).slice(0, 400));
  await shot('zz-error').catch(() => {});
}
rec('毎回の確かめ（コンソールのエラー・失敗した要求・5xx）', problems.length === 0, problems);
await context.close();
await browser.close();
console.log(`SUMMARY ok=${results.filter((r) => r.ok).length} ng=${results.filter((r) => !r.ok).length}`);
