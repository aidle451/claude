// Sprint 6 機能レビュー会の資料に貼る画面を撮る。この回に新しく書いた撮影用。
// 実行: docker compose run --rm --entrypoint node e2e e2e/manual/s6fr-capture.mjs <pc|sp>
//   pc: 1280×800・画素比 1（準備・0〜3）。sp: 375×812・画素比 2・タッチ（4）
// 決まり: page.evaluate は数・文字・真偽・座標だけを返す。図の点は座標の本物の押下で選ぶ。Cookie は書き出さない。
// 3 で 山田 太郎 と 佐藤 花子 がつながるので、pc の前と後にシードを入れ直す。
import { chromium } from '@playwright/test';
import fs from 'node:fs';

const kind = process.argv[2] === 'sp' ? 'sp' : 'pc';
const isMobile = kind === 'sp';
const width = isMobile ? 375 : 1280;
const height = isMobile ? 812 : 800;
const BASE = 'http://web:5173';
const IMG = '/app/docs/reviews/img';
const OUT = '/app/.playwright-mcp/s6fr';
fs.mkdirSync(OUT, { recursive: true });
const lines = [];
const log = (...args) => {
  const line = args.map((v) => (typeof v === 'string' ? v : JSON.stringify(v))).join(' ');
  lines.push(line);
  console.log(line);
};

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width, height },
  deviceScaleFactor: isMobile ? 2 : 1,
  isMobile,
  hasTouch: isMobile,
  locale: 'ja-JP',
});
const page = await context.newPage();
const problems = { console: [], failed: [], status: [] };
page.on('console', (m) => {
  if (m.type() === 'error') problems.console.push(m.text().slice(0, 160));
});
page.on('pageerror', (err) => problems.console.push(`pageerror ${String(err).slice(0, 160)}`));
page.on('requestfailed', (r) => problems.failed.push(`${r.method()} ${new URL(r.url()).pathname} ${r.failure()?.errorText}`));
page.on('response', (r) => {
  const p = new URL(r.url()).pathname;
  if (p.startsWith('/api/v1') && r.status() >= 400)
    problems.status.push(`${r.request().method()} ${p.replace(/[0-9a-f-]{36}/g, '<id>')} ${r.status()}`);
});

const shot = async (name) => {
  const file = `${IMG}/sprint-6-${name}-${kind}.png`;
  await page.screenshot({ path: file });
  log('写し', file.replace('/app/', ''));
};
const wait = (ms) => page.waitForTimeout(ms);
const pressEl = async (loc) => (isMobile ? loc.tap() : loc.click());
async function login(name) {
  await page.getByRole('heading', { name: 'デモユーザーを選んでログイン' }).waitFor();
  await page.getByLabel('名前・所属で絞り込む').fill(name.split(' ')[0]);
  await pressEl(page.locator('.login-card').getByRole('button', { name: new RegExp(`^${name}`) }));
  await page.locator('#graph-center-title').filter({ hasText: `中心: ${name}（あなた）` }).waitFor();
  await page.waitForFunction(() => !!document.querySelector('.graph-canvas')?._cyreg?.cy);
  await wait(1000);
}
async function logout() {
  await page.getByRole('banner').getByRole('button', { name: 'ログアウト' }).click();
  await page.getByRole('heading', { name: 'デモユーザーを選んでログイン' }).waitFor();
}
const viewSwitch = () => page.locator('.graph-stage').getByRole('radiogroup', { name: '図の表示' });
const guides = () => page.evaluate(() => document.querySelector('.graph-canvas')?._cyreg?.cy?.nodes('.ring-guide').length ?? -1);
async function chooseView(name) {
  await pressEl(viewSwitch().getByText(name, { exact: true }));
  const want = name === '同心円' ? 3 : 0;
  for (let i = 0; i < 80; i += 1) {
    if ((await guides()) === want) break;
    await wait(50);
  }
  await wait(600);
}
const checkedView = () =>
  page.evaluate(() => document.querySelector('.graph-view-switch input:checked')?.getAttribute('value') ?? 'なし');
const canvasSize = () =>
  page.evaluate(() => {
    const c = document.querySelector('.graph-canvas');
    return c ? `${c.clientWidth}x${c.clientHeight}` : 'なし';
  });
const heading = () => page.evaluate(() => document.querySelector('#detail h3')?.textContent?.trim() ?? '（見出しなし）');
async function collapseLeft() {
  const fold = page.getByRole('button', { name: '探す・一覧をたたむ' });
  if (await fold.isVisible()) {
    await fold.click();
    await wait(800);
  }
}
async function openLeft() {
  const b = page.getByRole('button', { name: '探す・一覧を開く' });
  if (await b.isVisible()) {
    await b.click();
    await wait(800);
  }
}
async function search(word) {
  const form = page.getByRole('search');
  await form.getByLabel('キーワード').fill(word);
  const res = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/search');
  await pressEl(form.getByRole('button', { name: '探す', exact: true }));
  const st = (await res).status();
  await wait(900);
  return st;
}
const nodeByName = (name) =>
  page.evaluate((n) => {
    const cy = document.querySelector('.graph-canvas')?._cyreg?.cy;
    const hit = cy?.nodes().toArray().find((x) => x.data('name') === n);
    return hit ? String(hit.id()) : null;
  }, name);
const isLabelHidden = (id) =>
  page.evaluate((i) => document.querySelector('.graph-canvas')._cyreg.cy.getElementById(i).hasClass('label-hidden'), id);
async function pressAt(id) {
  const p = await page.evaluate((target) => {
    const n = document.querySelector('.graph-canvas')?._cyreg?.cy?.getElementById(target);
    if (!n || n.empty()) return null;
    const r = n.renderedPosition();
    return { x: Number(r.x), y: Number(r.y) };
  }, id);
  const area = await page.locator('.graph-canvas').boundingBox();
  if (!p || !area) return '点が無い';
  const x = area.x + p.x;
  const y = area.y + p.y;
  const onCanvas = await page.evaluate(
    ([px, py]) => {
      const top = document.elementFromPoint(px, py);
      const c = document.querySelector('.graph-canvas');
      return !!(top && c && c.contains(top));
    },
    [x, y],
  );
  if (!onCanvas) return '点の上に別の要素';
  if (isMobile) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
  await wait(800);
  return '押した';
}
const selected = () =>
  page.evaluate(() => {
    const sel = document.querySelector('.graph-canvas')?._cyreg?.cy?.nodes('.is-selected').toArray()[0];
    return sel ? String(sel.data('name')) : 'なし';
  });
const pointCount = () =>
  page.evaluate(() => {
    const ns = document.querySelector('.graph-canvas')._cyreg.cy.nodes().toArray().filter((n) => !n.hasClass('ring-guide'));
    const ppl = ns.filter((n) => n.data('isGroup') !== true).length;
    return `点 ${ns.length}（人 ${ppl}・グループ ${ns.length - ppl}）`;
  });
const labelCounts = () =>
  page.evaluate(() => {
    const cy = document.querySelector('.graph-canvas')._cyreg.cy;
    const r = { '1次': [0, 0], グループ: [0, 0], '2次': [0, 0], '3次': [0, 0] };
    for (const n of cy.nodes().toArray()) {
      if (n.hasClass('ring-guide') || n.data('isCenter') === true) continue;
      const t = n.data('isGroup') === true ? 'グループ' : `${Number(n.data('hop'))}次`;
      if (!r[t]) continue;
      r[t][1] += 1;
      if (!n.hasClass('label-hidden')) r[t][0] += 1;
    }
    const f = (v) => `${v[0]}/${v[1]}`;
    const ppl = ['1次', '2次', '3次'].reduce((s, t) => [s[0] + r[t][0], s[1] + r[t][1]], [0, 0]);
    return `名前 中心を除く人 ${f(ppl)}・1次 ${f(r['1次'])}・G ${f(r['グループ'])}・2次 ${f(r['2次'])}・3次 ${f(r['3次'])}`;
  });
const matchInfo = () =>
  page.evaluate(() => {
    const m = document.querySelector('.graph-canvas')._cyreg.cy.nodes('.match').toArray();
    const shown = m.filter((n) => !n.hasClass('label-hidden')).map((n) => n.data('name'));
    return `候補の輪 ${m.length}・名前の出た候補 ${shown.length}（${shown.join('・') || 'なし'}）`;
  });
const peopleText = () =>
  page
    .locator('.graph-pane')
    .getByText(/合計/)
    .first()
    .innerText()
    .catch(() => 'なし');

await page.goto(BASE);

if (!isMobile) {
  // 準備・0
  await login('山田 太郎');
  await collapseLeft();
  log('0 左をたたむ', await canvasSize(), '表示', await checkedView(), await pointCount(), await labelCounts());
  await shot('d0-concentric-collapsed');
  // 1
  await chooseView('ネットワーク');
  log('1 ネットワーク', await canvasSize(), '輪の目安', await guides(), await labelCounts());
  await shot('d1-network-collapsed');
  // 2 鈴木 一郎 を選ぶ
  const sid = await nodeByName('鈴木 一郎');
  const hidden = await isLabelHidden(sid);
  log('2 鈴木 一郎 を選ぶ（選ぶ前の名前の隠れ', hidden, '）', await pressAt(sid), '選択', await selected(), '詳細', await heading());
  await shot('d2-network-select-suzuki');
  // 2 防災（左を開いて探す）
  await openLeft();
  log('2 防災', await search('防災'), await canvasSize(), '表示', await checkedView(), await matchInfo());
  const res = await page.locator('ul[aria-labelledby="search-peers-title"] > li').allInnerTexts();
  log('2 探した結果（ピア）', res.map((t) => t.split('\n')[0]));
  await shot('d2-network-bosai-open');
  await collapseLeft();
  log('2 防災の後にたたむ', await canvasSize(), await matchInfo());
  await shot('d2-network-bosai-collapsed');
  // 3 山田 太郎 → 佐藤 花子 に申請、佐藤 花子 で承認
  await openLeft();
  await search('データ分析');
  await pressEl(page.locator('ul[aria-labelledby="search-peers-title"]').getByRole('button', { name: /^佐藤 花子/ }));
  await wait(800);
  const cs = page.locator('#detail section.connect');
  await pressEl(cs.getByRole('button', { name: 'つながりを申請する' }));
  await cs.getByLabel(/^メッセージ/).fill('機能レビュー会の準備です。');
  const sent = page.waitForResponse(
    (r) => r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/v1/connection-requests',
  );
  await pressEl(cs.getByRole('button', { name: '申請を送る' }));
  log('3 申請', (await sent).status());
  await logout();
  await login('佐藤 花子');
  log('3 佐藤 花子 でログイン', await canvasSize(), '表示', await checkedView());
  await collapseLeft();
  await chooseView('ネットワーク');
  log('3 承認の前', await canvasSize(), await pointCount(), '人数の文', await peopleText(), await labelCounts());
  await shot('d3-network-before-accept');
  await page.getByRole('banner').getByRole('button', { name: /^お知らせ/ }).click();
  await wait(700);
  const item = page.locator('li.notice', { hasText: '山田 太郎さんから、つながりの申請が届きました。' });
  const acc = page.waitForResponse((r) => r.request().method() === 'POST' && /\/accept$/.test(new URL(r.url()).pathname));
  const net = page.waitForResponse((r) => /\/network$/.test(new URL(r.url()).pathname));
  await item.getByRole('button', { name: '承認する' }).click();
  log('3 承認', (await acc).status(), '取り直し', (await net).status());
  await wait(1400);
  await shot('d3-network-after-accept-notice');
  await page.locator('#detail').getByRole('button', { name: '閉じる' }).click();
  await wait(800);
  log('3 承認の後', await canvasSize(), '表示', await checkedView(), await pointCount(), '人数の文', await peopleText(), await labelCounts());
  await shot('d3-network-after-accept');
} else {
  // 4 スマホ
  await login('山田 太郎');
  log('4 同心円', await canvasSize(), '表示', await checkedView(), await labelCounts());
  await shot('d4-concentric');
  await chooseView('ネットワーク');
  log('4 ネットワーク', '輪の目安', await guides(), await labelCounts());
  await shot('d4-network');
  await chooseView('同心円');
  const id = await nodeByName('坂本 航');
  log('4 同心円で 坂本 航 をタップ', await pressAt(id), '選択', await selected(), '詳細', await heading());
  await shot('d4-concentric-sheet-open');
  await chooseView('ネットワーク');
  log(
    '4 シートを開いたままネットワーク',
    '輪の目安',
    await guides(),
    '選択',
    await selected(),
    '詳細',
    await heading(),
    'シートの閉じるが見える',
    await page.locator('#detail .sheet__close').isVisible(),
  );
  await shot('d4-network-sheet-open');
}

log('監視', problems);
fs.writeFileSync(`${OUT}/capture-${kind}.log`, lines.join('\n'));
await browser.close();
