// Sprint 6 サイクル3 の動作確認（デモの通し・状態の文の位置・手順書の記録）。この回に新しく書いた確かめ用。
// 実行: docker compose run --rm --entrypoint node e2e e2e/manual/s6c3-check.mjs <mode> <幅> <高さ> <画素比> <mobile 1|0> [opt]
//   mode: demo（デモの通し 0〜4）・states（状態の文の位置）・names・centerlabel・taps・recenter
// 決まり: page.evaluate は数・文字・真偽・座標だけを返す。図の点は座標の本物の押下で選ぶ。Cookie は書き出さない。
import { chromium } from '@playwright/test';
import fs from 'node:fs';

const [mode, w, h, dpr, mob, optArg] = process.argv.slice(2);
const width = Number(w);
const height = Number(h);
const isMobile = mob === '1';
const opt = optArg ?? '';
const VIEW = process.env.VIEW || 'ネットワーク';
const BASE = 'http://web:5173';
const IMG = '/app/docs/sprints/img';
const OUT = '/app/.playwright-mcp/s6c3';
fs.mkdirSync(OUT, { recursive: true });
const kind = isMobile ? 'sp' : 'pc';
const shot = async (name) => {
  const file = `${IMG}/sprint-6-C3-${name}-${kind}.png`;
  await page.screenshot({ path: file });
  log('写し', file.replace('/app/', ''));
};
const lines = [];
const log = (...args) => {
  const line = args.map((v) => (typeof v === 'string' ? v : JSON.stringify(v))).join(' ');
  lines.push(line);
  console.log(line);
};

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width, height },
  deviceScaleFactor: Number(dpr),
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

const wait = (ms) => page.waitForTimeout(ms);
const pressEl = async (loc) => (isMobile ? loc.tap() : loc.click());
const bottomTabs = () => page.getByRole('navigation', { name: '画面の切り替え' });
async function tab(name) {
  await bottomTabs().getByRole('button', { name: new RegExp(`^${name}`) }).tap();
  await wait(300);
}
async function login(name) {
  await page.getByRole('heading', { name: 'デモユーザーを選んでログイン' }).waitFor();
  await page.getByLabel('名前・所属で絞り込む').fill(name.split(' ')[0]);
  await pressEl(page.locator('.login-card').getByRole('button', { name: new RegExp(`^${name}`) }));
  await page.locator('#graph-center-title').filter({ hasText: `中心: ${name}（あなた）` }).waitFor();
  await page.waitForFunction(() => !!document.querySelector('.graph-canvas')?._cyreg?.cy);
  await wait(900);
}
async function logout() {
  if (isMobile) {
    await tab('自分');
    await page.locator('section.me-pane').getByRole('button', { name: 'ログアウト' }).tap();
  } else {
    await page.getByRole('banner').getByRole('button', { name: 'ログアウト' }).click();
  }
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
  await wait(450);
}
const checkedView = () =>
  page.evaluate(() => document.querySelector('.graph-view-switch input:checked')?.getAttribute('value') ?? 'なし');
const canvasSize = () =>
  page.evaluate(() => {
    const c = document.querySelector('.graph-canvas');
    return c ? `${c.clientWidth}x${c.clientHeight}` : 'なし';
  });
const heading = () => page.evaluate(() => document.querySelector('#detail h3')?.textContent?.trim() ?? '（見出しなし）');
async function fitAll() {
  await pressEl(page.getByRole('button', { name: '全体を表示' }));
  await wait(600);
}
async function zoomTo(lv) {
  await page.evaluate((level) => {
    const c = document.querySelector('.graph-canvas');
    c._cyreg.cy.zoom({ level, renderedPosition: { x: c.clientWidth / 2, y: c.clientHeight / 2 } });
  }, lv);
  await wait(600);
}
async function collapseLeft() {
  const fold = page.getByRole('button', { name: '探す・一覧をたたむ' });
  if (await fold.isVisible()) {
    await fold.click();
    await wait(700);
  }
}
async function openLeft() {
  const b = page.getByRole('button', { name: '探す・一覧を開く' });
  if (await b.isVisible()) {
    await b.click();
    await wait(700);
  }
}
async function closeSheet() {
  if (!isMobile) return;
  const close = page.locator('#detail .sheet__close');
  if (await close.isVisible()) {
    await close.tap();
    await wait(450);
  }
}
async function search(word) {
  if (isMobile) await tab('探す・一覧');
  const form = page.getByRole('search');
  await form.getByLabel('キーワード').fill(word);
  const res = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/search');
  await pressEl(form.getByRole('button', { name: '探す', exact: true }));
  const st = (await res).status();
  await wait(800);
  return st;
}
const nodeByName = (name) =>
  page.evaluate((n) => {
    const cy = document.querySelector('.graph-canvas')?._cyreg?.cy;
    const hit = cy?.nodes().toArray().find((x) => x.data('name') === n);
    return hit ? String(hit.id()) : null;
  }, name);
const pointOf = (id) =>
  page.evaluate((target) => {
    const n = document.querySelector('.graph-canvas')?._cyreg?.cy?.getElementById(target);
    if (!n || n.empty()) return null;
    const p = n.renderedPosition();
    return { x: Number(p.x), y: Number(p.y) };
  }, id);
const topAt = (x, y) =>
  page.evaluate(
    ([px, py]) => {
      const top = document.elementFromPoint(px, py);
      const area = document.querySelector('.graph-canvas');
      if (top && area && area.contains(top)) return 'canvas';
      if (!top) return '（なし）';
      return `${top.tagName.toLowerCase()}.${String(top.closest('[class]')?.className ?? '').split(' ')[0]}`;
    },
    [x, y],
  );
async function pressAt(id) {
  const p = await pointOf(id);
  const box = await page.locator('.graph-canvas').boundingBox();
  if (!p || !box) return { pressed: false, top: '点が無い' };
  const x = box.x + p.x;
  const y = box.y + p.y;
  const inView = p.x >= 0 && p.y >= 0 && p.x <= box.width && p.y <= box.height;
  const top = inView ? await topAt(x, y) : 'キャンバスの外';
  if (top !== 'canvas') return { pressed: false, top };
  if (isMobile) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
  await wait(750);
  return { pressed: true, top };
}
const selected = () =>
  page.evaluate(() => {
    const sel = document.querySelector('.graph-canvas')?._cyreg?.cy?.nodes('.is-selected').toArray()[0];
    return sel ? { id: String(sel.id()), name: String(sel.data('name')), labelHidden: sel.hasClass('label-hidden') } : null;
  });
const points = () =>
  page.evaluate(() =>
    document
      .querySelector('.graph-canvas')
      ._cyreg.cy.nodes()
      .toArray()
      .filter((n) => !n.hasClass('ring-guide'))
      .map((n) => ({ id: String(n.id()), name: String(n.data('name')), center: n.data('isCenter') === true })),
  );
const positions = () =>
  page.evaluate(() => {
    const out = {};
    for (const n of document.querySelector('.graph-canvas')._cyreg.cy.nodes().toArray()) {
      if (n.hasClass('ring-guide')) continue;
      const p = n.renderedPosition();
      out[String(n.data('name'))] = [Number(p.x), Number(p.y)];
    }
    return out;
  });
const labelCounts = () =>
  page.evaluate(() => {
    const cy = document.querySelector('.graph-canvas')._cyreg.cy;
    const r = { 中心: [0, 0], '1次': [0, 0], グループ: [0, 0], '2次': [0, 0], '3次': [0, 0] };
    const hidden1 = [];
    const boxes = [];
    for (const n of cy.nodes().toArray()) {
      if (n.hasClass('ring-guide')) continue;
      const t = n.data('isCenter') === true ? '中心' : n.data('isGroup') === true ? 'グループ' : `${Number(n.data('hop'))}次`;
      if (!r[t]) continue;
      r[t][1] += 1;
      if (!n.hasClass('label-hidden') && !n.hasClass('is-selected')) {
        r[t][0] += 1;
        const bb = n.renderedBoundingBox({ includeNodes: false, includeEdges: false, includeLabels: true, includeOverlays: false });
        if (bb.w > 0) boxes.push(bb);
      }
      if (t === '1次' && n.hasClass('label-hidden')) hidden1.push(String(n.data('name')));
    }
    let pairs = 0;
    for (let i = 0; i < boxes.length; i += 1)
      for (let j = i + 1; j < boxes.length; j += 1) {
        const a = boxes[i];
        const b = boxes[j];
        if (Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1) > 0.5 && Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1) > 0.5) pairs += 1;
      }
    const f = (v) => `${v[0]}/${v[1]}`;
    const ppl = ['中心', '1次', '2次', '3次'].reduce((s, t) => [s[0] + r[t][0], s[1] + r[t][1]], [0, 0]);
    return `中心 ${f(r['中心'])} 1次 ${f(r['1次'])} G ${f(r['グループ'])} 2次 ${f(r['2次'])} 3次 ${f(r['3次'])} 人 ${f(ppl)} 隠れた1次 ${hidden1.join('・') || 'なし'} 名前の重なり ${pairs}`;
  });
const matchInfo = () =>
  page.evaluate(() => {
    const m = document.querySelector('.graph-canvas')._cyreg.cy.nodes('.match').toArray();
    return `候補 ${m.length} 名前の出た候補 ${m.filter((n) => !n.hasClass('label-hidden')).length}（${m
      .filter((n) => !n.hasClass('label-hidden'))
      .map((n) => n.data('name'))
      .join('・')}）`;
  });
const probeCenter = () =>
  page.evaluate(() => {
    const cy = document.querySelector('.graph-canvas')._cyreg.cy;
    const ctr = cy.nodes().toArray().find((n) => n.data('isCenter') === true);
    const lb = ctr.renderedBoundingBox({ includeNodes: false, includeEdges: false, includeLabels: true, includeOverlays: false });
    const cz = Number(ctr.style('z-index'));
    const front = [];
    for (const n of cy.nodes().toArray()) {
      if (n === ctr || n.hasClass('ring-guide') || n.hasClass('is-selected')) continue;
      const nb = n.renderedBoundingBox({ includeNodes: true, includeEdges: false, includeLabels: false, includeOverlays: false });
      const ox = Math.min(lb.x2, nb.x2) - Math.max(lb.x1, nb.x1);
      const oy = Math.min(lb.y2, nb.y2) - Math.max(lb.y1, nb.y1);
      if (ox > 2 && oy > 2 && Number(n.style('z-index')) > cz) front.push(`${n.data('name')} ${Math.round(ox)}x${Math.round(oy)}`);
    }
    return { above: ctr.hasClass('label-above'), hidden: ctr.hasClass('label-hidden'), front };
  });
const box = async (loc) => {
  const b = await loc.boundingBox();
  return b ? `${Math.round(b.x)},${Math.round(b.y)}-${Math.round(b.x + b.width)},${Math.round(b.y + b.height)}` : 'なし';
};

function finish() {
  log('監視', problems);
  fs.writeFileSync(`${OUT}/${mode}-${width}x${height}-${kind}${opt ? `-${opt}` : ''}-${VIEW === '同心円' ? 'c' : 'n'}.log`, lines.join('\n'));
}

await page.goto(BASE);
const T = `${width}x${height}`;

// ------------------------------------------------------------ demo
if (mode === 'demo' && !isMobile) {
  await login('山田 太郎');
  log('0 開いた時のキャンバス', await canvasSize());
  await collapseLeft();
  log('0 たたんだ後のキャンバス', await canvasSize(), '表示', await checkedView());
  await shot('demo-0-collapsed');
  await chooseView('ネットワーク');
  log('1 ネットワーク', await canvasSize(), '輪の目安', await guides(), await labelCounts());
  await shot('demo-1-network');
  await chooseView('同心円');
  log('1 同心円に戻す', '輪の目安', await guides(), await labelCounts());
  await shot('demo-1-concentric');
  await chooseView('ネットワーク');
  for (const name of ['鈴木 一郎', '坂本 航']) {
    const id = await nodeByName(name);
    const before = await page.evaluate((i) => document.querySelector('.graph-canvas')._cyreg.cy.getElementById(i).hasClass('label-hidden'), id);
    const pr = await pressAt(id);
    log('2 選ぶ', name, '選ぶ前の名前が隠れていた', before, '押下', pr, '選択', await selected(), '詳細', await heading(), '中心の名前', await probeCenter());
    await shot(`demo-2-select-${name === '鈴木 一郎' ? 'suzuki' : 'sakamoto'}`);
  }
  await openLeft();
  log('2 探すために左を開いた', await canvasSize());
  log('2 防災', await search('防災'), await canvasSize());
  log('2 ネットワーク', await matchInfo());
  const res = await page.locator('ul[aria-labelledby="search-peers-title"] > li').allInnerTexts();
  log('2 探した結果の一覧', res.map((t) => t.split('\n')[0]));
  await shot('demo-2-bosai-open-network');
  await collapseLeft();
  log('2 防災の後にたたむ', await canvasSize(), await matchInfo(), await labelCounts());
  await shot('demo-2-bosai-collapsed-network');
  await chooseView('同心円');
  log('2 同心円', await matchInfo());
  await shot('demo-2-bosai-collapsed-concentric');
  await chooseView('ネットワーク');
  // 3: 山田 太郎 から 佐藤 花子 に申請 → 佐藤 花子 で承認
  await openLeft();
  await search('データ分析');
  await pressEl(page.locator('ul[aria-labelledby="search-peers-title"]').getByRole('button', { name: /^佐藤 花子/ }));
  await wait(700);
  const cs = page.locator('#detail section.connect');
  await pressEl(cs.getByRole('button', { name: 'つながりを申請する' }));
  await cs.getByLabel(/^メッセージ/).fill('デモの通しです。');
  const sent = page.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/v1/connection-requests');
  await pressEl(cs.getByRole('button', { name: '申請を送る' }));
  log('3 申請', (await sent).status(), '表示', await checkedView());
  await logout();
  await login('佐藤 花子');
  log('3 佐藤 花子 でログイン 左', await canvasSize(), '表示', await checkedView());
  await collapseLeft();
  await chooseView('ネットワーク');
  const before = await positions();
  log('3 承認の前', await canvasSize(), '点', Object.keys(before).length, await labelCounts());
  await shot('demo-3-before');
  await page.getByRole('banner').getByRole('button', { name: /^お知らせ/ }).click();
  await wait(600);
  const item = page.locator('li.notice', { hasText: '山田 太郎さんから、つながりの申請が届きました。' });
  const acc = page.waitForResponse((r) => r.request().method() === 'POST' && /\/accept$/.test(new URL(r.url()).pathname));
  const net = page.waitForResponse((r) => /\/network$/.test(new URL(r.url()).pathname));
  await item.getByRole('button', { name: '承認する' }).click();
  log('3 承認', (await acc).status(), '取り直し', (await net).status());
  await wait(1200);
  await shot('demo-3-after-notice');
  await page.locator('#detail').getByRole('button', { name: '閉じる' }).click();
  await wait(600);
  const after = await positions();
  const moved = Object.keys(before)
    .filter((k) => after[k])
    .map((k) => Math.hypot(after[k][0] - before[k][0], after[k][1] - before[k][1]));
  moved.sort((a, b) => a - b);
  log('3 承認の後', await canvasSize(), '表示', await checkedView(), '輪の目安', await guides(), '点', Object.keys(after).length,
    '人数の文', await page.locator('.graph-pane').getByText(/合計/).first().innerText().catch(() => 'なし'),
    '動いた距離 平均', Math.round(moved.reduce((s, v) => s + v, 0) / moved.length), '最大', Math.round(moved.at(-1)), await labelCounts());
  await shot('demo-3-after');
  finish();
}
if (mode === 'demo' && isMobile) {
  await login('山田 太郎');
  const legend = page.locator('.graph-legend-toggle__summary');
  log('4 図の見方', await box(legend), '切り替え', await box(viewSwitch()), 'キャンバス', await canvasSize());
  await chooseView('ネットワーク');
  log('4 ネットワーク', '輪の目安', await guides(), await labelCounts());
  await shot('demo-4-network');
  const id = await nodeByName('坂本 航');
  const pr = await pressAt(id);
  log('4 坂本 航 をタップ', pr, '選択', await selected(), '詳細', await heading(), 'シート', await page.locator('#detail').getAttribute('data-presentation'));
  await shot('demo-4-select-sheet');
  await chooseView('同心円');
  log('4 シートを開いたまま同心円', '輪の目安', await guides(), '選択', await selected(), '詳細', await heading(), 'シートが見える', await page.locator('#detail .sheet__close').isVisible());
  await shot('demo-4-sheet-concentric');
  await chooseView('ネットワーク');
  log('4 シートを開いたままネットワーク', '輪の目安', await guides(), '選択', await selected(), '詳細', await heading());
  await shot('demo-4-sheet-network');
  await closeSheet();
  log('4 閉じた後', await probeCenter());
  // 2 の探す・候補の輪をスマホでも
  log('4 防災', await search('防災'));
  await tab('つながり');
  log('4 防災 ネットワーク', await matchInfo());
  await shot('demo-4-bosai-network');
  finish();
}

// ------------------------------------------------------------ states（状態の文の位置。キャンバスの上端からの距離）
if (mode === 'states') {
  const font200 = opt === '200';
  if (font200) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  await login('山田 太郎');
  if (font200) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  const me = await page.evaluate(async () => (await (await fetch('/api/v1/me')).json()).id ?? null);
  const measure = async (label) => {
    const r = await page.evaluate(() => {
      const c = document.querySelector('.graph-canvas').getBoundingClientRect();
      const rel = (sel) => {
        const el = document.querySelector(sel);
        if (!el) return null;
        const b = el.getBoundingClientRect();
        return b.height > 0 ? Math.round((b.top - c.top) * 10) / 10 : null;
      };
      return {
        キャンバス上端: Math.round(c.top),
        帯: rel('.graph-overlay'),
        切り替え: rel('.graph-view-switch'),
        切り替え高さ: Math.round(document.querySelector('.graph-view-switch').getBoundingClientRect().height),
        図の見方: rel('.graph-legend-toggle__summary'),
        状態の箱: rel('.graph-state'),
        状態の入れ物: rel('.graph-state .status'),
        状態の文: rel('.graph-state .status__message'),
        ボタン: rel('.graph-state .button-retry'),
        空の文: rel('.graph-message__empty'),
      };
    });
    log(label, r);
  };
  const center = `/api/v1/peers/${me}/network`;
  for (const v of ['同心円', 'ネットワーク']) {
    // 読み込み中
    await page.route((u) => u.pathname.endsWith("/network"), async (route) => {
      await new Promise((ok) => setTimeout(ok, 4000));
      await route.continue();
    });
    await page.reload();
    await page.locator('#graph-center-title').waitFor();
    if (font200) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    if (v === 'ネットワーク') await pressEl(viewSwitch().getByText('ネットワーク', { exact: true }));
    await wait(1200);
    await measure(`${v} 読み込み中`);
    await shot(`states-loading-${v === '同心円' ? 'concentric' : 'network'}${font200 ? '-200' : ''}`);
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    // エラー
    await page.route((u) => u.pathname.endsWith("/network"), (route) => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ code: 'UNAVAILABLE', message: '確かめ用' }) }));
    await page.reload();
    await page.locator('#graph-center-title').waitFor();
    if (font200) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    if (v === 'ネットワーク') await pressEl(viewSwitch().getByText('ネットワーク', { exact: true }));
    await page.locator('.button-retry').waitFor();
    await wait(400);
    await measure(`${v} エラー`);
    await shot(`states-error-${v === '同心円' ? 'concentric' : 'network'}${font200 ? '-200' : ''}`);
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    // 空（中心だけ）
    await page.route((u) => u.pathname.endsWith("/network"), async (route) => {
      const res = await route.fetch();
      const body = await res.json();
      body.nodes = body.nodes.filter((n) => n.hop === 0);
      for (const k of ['edges', 'groups', 'memberships', 'groupConnections', 'groupGroupConnections']) if (Array.isArray(body[k])) body[k] = [];
      await route.fulfill({ response: res, json: body });
    });
    await page.reload();
    await page.locator('#graph-center-title').waitFor();
    if (font200) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    if (v === 'ネットワーク') await pressEl(viewSwitch().getByText('ネットワーク', { exact: true }));
    await page.locator('.graph-message__empty').waitFor();
    await wait(500);
    await measure(`${v} 空`);
    await shot(`states-empty-${v === '同心円' ? 'concentric' : 'network'}${font200 ? '-200' : ''}`);
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  }
  log('中心の url の形', center.replace(/[0-9a-f-]{36}/, '<id>'));
  finish();
}

// ------------------------------------------------------------ names（S2-3-95 の記録）
if (mode === 'names') {
  await login('山田 太郎');
  if (opt === 'collapsed') await collapseLeft();
  await chooseView('ネットワーク');
  log('最初', await canvasSize(), await labelCounts());
  await shot(`names-${T}-dpr${dpr}${opt ? '-' + opt : ''}-first`);
  await fitAll();
  await zoomTo(2);
  log('2倍', await canvasSize(), await labelCounts());
  await fitAll();
  if (opt === 'collapsed') await openLeft();
  await search('防災');
  if (isMobile) await tab('つながり');
  if (opt === 'collapsed') await collapseLeft();
  log('防災の後 ネットワーク', await canvasSize(), await labelCounts(), await matchInfo());
  await chooseView('同心円');
  log('防災の後 同心円', await matchInfo());
  finish();
}

// ------------------------------------------------------------ centerlabel（選んだ後の中心の名前）
if (mode === 'centerlabel') {
  await login('山田 太郎');
  if (opt === 'collapsed') await collapseLeft();
  if (VIEW === 'ネットワーク') await chooseView('ネットワーク');
  log('キャンバス', await canvasSize(), VIEW);
  const pts = (await points()).filter((p) => !p.center);
  let above = 0;
  let front = 0;
  let hidden = 0;
  let missed = 0;
  for (const p of pts) {
    await closeSheet();
    const pr = await pressAt(p.id);
    const sel = await selected();
    if (!pr.pressed || sel?.id !== p.id) {
      missed += 1;
      log('選べない', p.name, pr.top, sel?.name ?? null);
      // 選べない時は Escape で外して次へ
      await page.keyboard.press('Escape');
      continue;
    }
    const r = await probeCenter();
    if (r.above) above += 1;
    if (r.front.length > 0) front += 1;
    if (r.hidden) hidden += 1;
    if (r.above || r.front.length > 0 || r.hidden) log('記録', p.name, r);
  }
  log('結果', `中心の名前が上 ${above}/${pts.length}`, `手前の点が重なった ${front}`, `中心の名前が隠れた ${hidden}`, `押下で選べなかった ${missed}`);
  finish();
}

// ------------------------------------------------------------ taps（スマホ。詳細シートを閉じた状態で毎回押す）
if (mode === 'taps') {
  await login('山田 太郎');
  if (VIEW === 'ネットワーク') await chooseView('ネットワーク');
  await fitAll();
  const pts = (await points()).filter((p) => !p.center);
  let ok = 0;
  const ng = [];
  for (const p of pts) {
    // 毎回読み込み直す（シートを閉じ、何も選んでいない、ずらしの無い最初の表示から押す）
    await page.reload();
    await page.locator('#graph-center-title').waitFor();
    await page.waitForFunction(() => !!document.querySelector('.graph-canvas')?._cyreg?.cy);
    await wait(900);
    if (VIEW === 'ネットワーク') await chooseView('ネットワーク');
    await fitAll();
    const pr = await pressAt(p.id);
    const sel = await selected();
    const hd = await heading();
    if (pr.pressed && sel?.id === p.id && hd.includes(p.name)) ok += 1;
    else ng.push(`${p.name}→${pr.top}/${sel?.name ?? 'なし'}`);
  }
  log('結果', VIEW, `${ok}/${pts.length}`, ng);
  finish();
}

// ------------------------------------------------------------ recenter（ネットワーク表示のまま中心を替える時間）
if (mode === 'recenter') {
  const rounds = Number(process.env.ROUNDS || 3);
  await login('山田 太郎');
  await chooseView('ネットワーク');
  const install = () =>
    page.evaluate(() => {
      const cy = document.querySelector('.graph-canvas')._cyreg.cy;
      const st = { t0: null, changes: [] };
      window.__c3 = st;
      document.addEventListener('pointerdown', () => {
        if (st.t0 === null) st.t0 = performance.now();
      }, { capture: true, once: true });
      document.addEventListener('click', () => {
        if (st.t0 === null) st.t0 = performance.now();
      }, { capture: true, once: true });
      let last = '';
      const sig = () => {
        const c = document.querySelector('.graph-canvas')?._cyreg?.cy ?? cy;
        let s = 0;
        let ctr = 'なし';
        for (const n of c.nodes().toArray()) {
          const p = n.position();
          s += p.x * 0.37 + p.y;
          if (n.data('isCenter') === true) ctr = n.data('name');
        }
        return `${ctr}|${c.nodes().length}|${Math.round(s)}`;
      };
      last = sig();
      st.timer = setInterval(() => {
        const g = sig();
        if (g !== last) {
          st.changes.push({ t: performance.now(), g });
          last = g;
        }
      }, 5);
    });
  const read = () =>
    page.evaluate(() => {
      const st = window.__c3;
      clearInterval(st.timer);
      const ent = performance
        .getEntriesByType('resource')
        .filter((e) => new URL(e.name).pathname.endsWith('/network') && e.startTime >= st.t0 - 5);
      const resEnd = ent.length ? ent[ent.length - 1].responseEnd : null;
      const lastT = st.changes.length ? st.changes[st.changes.length - 1].t : null;
      return {
        total: lastT !== null ? Math.round(lastT - st.t0) : null,
        rebuild: lastT !== null && resEnd !== null ? Math.round(lastT - resEnd) : null,
        net: resEnd !== null ? Math.round(resEnd - st.t0) : null,
        changes: st.changes.length,
      };
    });
  const res = { to: [], back: [] };
  for (let i = 0; i < rounds; i += 1) {
    await closeSheet();
    await pressAt(await nodeByName('坂本 航'));
    await install();
    await pressEl(page.locator('#detail').getByRole('button', { name: 'この人のつながりを見る' }));
    await page.locator('#graph-center-title').filter({ hasText: '坂本 航' }).waitFor();
    await wait(1200);
    const a = await read();
    res.to.push(a);
    log('坂本 航へ', i + 1, a, '表示', await checkedView(), '輪の目安', await guides(), await canvasSize());
    if (i === 0) await shot(`recenter-sakamoto-${T}`);
    await install();
    await pressEl(page.getByRole('button', { name: '自分を中心に戻す' }));
    await page.locator('#graph-center-title').filter({ hasText: '山田 太郎' }).waitFor();
    await wait(1200);
    const b = await read();
    res.back.push(b);
    log('自分へ', i + 1, b, '表示', await checkedView(), '輪の目安', await guides());
  }
  const med = (arr, k) => {
    const v = arr.map((x) => x[k]).filter((x) => x !== null).sort((p, q) => p - q);
    return v.length ? v[Math.floor(v.length / 2)] : null;
  };
  log('中央値 坂本 航へ', '止まるまで', med(res.to, 'total'), '作り直し', med(res.to, 'rebuild'));
  log('中央値 自分へ', '止まるまで', med(res.back, 'total'), '作り直し', med(res.back, 'rebuild'));
  finish();
}

await browser.close();
