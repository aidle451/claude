// Sprint 7 サイクル3 の動作確認（デモの通し）。この回に新しく書いた確かめ用。E2E・整形の対象外。
// 実行: docker compose run --rm --entrypoint node e2e e2e/manual/s7c3-check.mjs <mode> <幅> <高さ> <画素比> <mobile 1|0> [opt]
//   mode: empty（つながりの無い人の図。opt=名前。DB で線を外した人）・bousai（デモの承認の後の「防災テックの会」）・
//         s6pc（Sprint 6 の会の手順 0〜3）・s6sp（Sprint 6 の会の手順 4）
// 決まり: page.evaluate は数・文字・真偽・座標だけを返す。Cookie は書き出さない。
import { chromium } from '@playwright/test';

const [mode, w, h, dpr, mob, optArg] = process.argv.slice(2);
const width = Number(w);
const height = Number(h);
const isMobile = mob === '1';
const opt = optArg ?? '';
const BASE = 'http://web:5173';
const IMG = '/app/docs/sprints/img';
const kind = isMobile ? 'sp' : 'pc';
const log = (...args) => console.log(args.map((v) => (typeof v === 'string' ? v : JSON.stringify(v))).join(' '));

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width, height },
  deviceScaleFactor: Number(dpr),
  isMobile,
  hasTouch: isMobile,
  locale: 'ja-JP',
});
const page = await context.newPage();
const watch = { console: [], warn: 0, failed: [], status: [] };
page.on('console', (m) => {
  if (m.type() === 'error') watch.console.push(m.text().slice(0, 160));
  if (m.type() === 'warning') watch.warn += 1;
});
page.on('pageerror', (err) => watch.console.push(`pageerror ${String(err).slice(0, 160)}`));
page.on('requestfailed', (r) => watch.failed.push(`${r.method()} ${new URL(r.url()).pathname} ${r.failure()?.errorText}`));
page.on('response', (r) => {
  const p = new URL(r.url()).pathname;
  if (p.startsWith('/api/v1') && r.status() >= 400)
    watch.status.push(`${r.request().method()} ${p.replace(/[0-9a-f-]{36}/g, '<id>')} ${r.status()}`);
});

const wait = (ms) => page.waitForTimeout(ms);
const press = async (loc) => (isMobile ? loc.tap() : loc.click());
const shot = async (name) => {
  const file = `${IMG}/sprint-7-c3-${name}-${kind}.png`;
  await page.screenshot({ path: file });
  log('写し', file.replace('/app/', ''));
};
const fmt = (b) => (b ? `x${Math.round(b.x)}〜${Math.round(b.x + b.width)} y${Math.round(b.y)}〜${Math.round(b.y + b.height)}` : 'なし');
const hitRect = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const hitCircle = (c, b) => {
  const nx = Math.max(b.x, Math.min(c.cx, b.x + b.width));
  const ny = Math.max(b.y, Math.min(c.cy, b.y + b.height));
  return Math.hypot(c.cx - nx, c.cy - ny) < c.r;
};

async function tab(name) {
  await page.getByRole('navigation', { name: '画面の切り替え' }).getByRole('button', { name: new RegExp(`^${name}`) }).tap();
  await wait(350);
}
async function login(name) {
  await page.getByRole('heading', { name: 'デモユーザーを選んでログイン' }).waitFor();
  await page.getByLabel('名前・所属で絞り込む').fill(name.split(' ')[0]);
  await press(page.locator('.login-card').getByRole('button', { name: new RegExp(`^${name}`) }));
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
const ringCount = () => page.evaluate(() => document.querySelector('.graph-canvas')?._cyreg?.cy?.nodes('.ring-guide').length ?? -1);
const switcher = () => page.locator('.graph-stage').getByRole('radiogroup', { name: '図の表示' });
async function view(name) {
  await press(switcher().getByText(name, { exact: true }));
  const want = name === '同心円' ? 3 : 0;
  for (let i = 0; i < 80 && (await ringCount()) !== want; i += 1) await wait(50);
  await wait(500);
}
const viewNow = () => page.evaluate(() => document.querySelector('.graph-view-switch input:checked')?.getAttribute('value') ?? 'なし');
const canvasSize = () =>
  page.evaluate(() => {
    const c = document.querySelector('.graph-canvas');
    return c ? `${c.clientWidth}x${c.clientHeight}` : 'なし';
  });
const detailTitle = () => page.evaluate(() => document.querySelector('#detail h3')?.textContent?.trim() ?? '（見出しなし）');
async function fold() {
  const b = page.getByRole('button', { name: '探す・一覧をたたむ' });
  if (await b.isVisible()) {
    await b.click();
    await wait(700);
  }
}
async function unfold() {
  const b = page.getByRole('button', { name: '探す・一覧を開く' });
  if (await b.isVisible()) {
    await b.click();
    await wait(700);
  }
}
async function closeSheet() {
  if (!isMobile) return;
  const b = page.locator('#detail .sheet__close');
  if (await b.isVisible()) {
    await b.tap();
    await wait(450);
  }
}
async function find(word) {
  if (isMobile) await tab('探す・一覧');
  const form = page.getByRole('search');
  await form.getByLabel('キーワード').fill(word);
  const res = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/search');
  await press(form.getByRole('button', { name: '探す', exact: true }));
  const st = (await res).status();
  await wait(800);
  return st;
}
/** 名前の点の画面の座標（キャンバスの外なら null） */
const screenPoint = (name) =>
  page.evaluate((nm) => {
    const c = document.querySelector('.graph-canvas');
    const n = c?._cyreg?.cy?.nodes().toArray().find((x) => x.data('name') === nm);
    if (!n) return null;
    const rc = c.getBoundingClientRect();
    const p = n.renderedPosition();
    const x = rc.left + Number(p.x);
    const y = rc.top + Number(p.y);
    const top = document.elementFromPoint(x, y);
    return { x, y, onCanvas: !!top && c.contains(top), model: [Math.round(n.position('x')), Math.round(n.position('y'))] };
  }, name);
async function pressNode(name) {
  const p = await screenPoint(name);
  if (!p || !p.onCanvas) return { pressed: false, p };
  if (isMobile) await page.touchscreen.tap(p.x, p.y);
  else await page.mouse.click(p.x, p.y);
  await wait(800);
  return { pressed: true, model: p.model };
}
const selectedName = () =>
  page.evaluate(() => {
    const s = document.querySelector('.graph-canvas')?._cyreg?.cy?.nodes('.is-selected').toArray()[0];
    return s ? String(s.data('name')) : null;
  });
const positionsByName = () =>
  page.evaluate(() => {
    const out = {};
    for (const n of document.querySelector('.graph-canvas')._cyreg.cy.nodes().toArray()) {
      if (n.hasClass('ring-guide')) continue;
      const p = n.renderedPosition();
      out[String(n.data('name'))] = [Number(p.x), Number(p.y)];
    }
    return out;
  });
/** 名前の出ている数（選んだ点は数えない）と、名前どうしの重なりの組の数 */
const nameCounts = () =>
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
    return `名前 中心 ${f(r['中心'])} 1次 ${f(r['1次'])} G ${f(r['グループ'])} 2次 ${f(r['2次'])} 3次 ${f(r['3次'])} 人 ${f(ppl)} 隠れた1次 ${hidden1.join('・') || 'なし'} 名前の重なり ${pairs}`;
  });
const candidates = () =>
  page.evaluate(() => {
    const m = document.querySelector('.graph-canvas')._cyreg.cy.nodes('.match').toArray();
    const shown = m.filter((n) => !n.hasClass('label-hidden')).map((n) => n.data('name'));
    return `候補 ${m.length} 名前の出た候補 ${shown.length}（${shown.join('・')}）`;
  });
const summaryText = () =>
  page.evaluate(() => document.querySelector('.graph-summary')?.textContent?.replace(/\s+/g, '') ?? 'なし');
const unread = () =>
  page.evaluate(() => {
    const b = [...document.querySelectorAll('button')].find((x) => /^お知らせ/.test(x.textContent?.trim() ?? '') && x.offsetParent);
    return b ? b.textContent.replace(/\s+/g, '') : 'なし';
  });
/** 中心の点（画面の座標の円）と名前の箱 */
const centerShape = () =>
  page.evaluate(() => {
    const c = document.querySelector('.graph-canvas');
    const n = c?._cyreg?.cy?.nodes().toArray().find((x) => x.data('isCenter') === true);
    if (!n) return null;
    const rc = c.getBoundingClientRect();
    const p = n.renderedPosition();
    const bb = n.renderedBoundingBox({ includeNodes: false, includeEdges: false, includeLabels: true });
    return {
      cx: rc.left + Number(p.x),
      cy: rc.top + Number(p.y),
      r: Number(n.renderedWidth()) / 2,
      off: [Math.round(Number(p.x) - rc.width / 2), Math.round(Number(p.y) - rc.height / 2)],
      label: n.hasClass('label-hidden') || !(bb.w > 0) ? null : { x: rc.left + bb.x1, y: rc.top + bb.y1, width: bb.w, height: bb.h },
    };
  });
async function setFont200() {
  await page.evaluate(() => {
    const s = document.createElement('style');
    s.id = 's7c3-font';
    s.textContent = 'html { font-size: 200% }';
    document.head.appendChild(s);
  });
  await wait(800);
}

// ------------------------------------------------------------------ empty（見せること 1）
if (mode === 'empty') {
  await page.goto(BASE);
  await login(opt);
  await setFont200();
  for (const v of ['同心円', 'ネットワーク']) {
    await view(v);
    const sel = isMobile ? '.graph-summary__empty' : '.graph-message .graph-message__empty';
    const loc = page.locator(sel);
    const text = (await loc.isVisible()) ? await loc.boundingBox() : null;
    const words = await loc.textContent().catch(() => null);
    const c = await centerShape();
    const canvas = await page.locator('.graph-canvas').boundingBox();
    const tabs = isMobile ? await page.getByRole('navigation', { name: '画面の切り替え' }).boundingBox() : null;
    const tabsTop = tabs?.y ?? height;
    const ng = [];
    if (!text || !c) ng.push('箱が取れない');
    else {
      if (hitCircle(c, text)) ng.push('文が中心の円に重なる');
      if (c.label && hitRect(text, c.label)) ng.push('文が中心の名前に重なる');
      if (!c.label) ng.push('中心の名前が出ていない');
      if (c.cy + c.r > tabsTop) ng.push('中心の円が下のタブにかかる');
      if (c.label && c.label.y + c.label.height > tabsTop) ng.push('中心の名前が下のタブにかかる');
    }
    const circle = c ? { x: c.cx - c.r, y: c.cy - c.r, width: 2 * c.r, height: 2 * c.r } : null;
    const row = await page.evaluate(() => document.querySelector('.graph-summary-row')?.getAttribute('data-empty') ?? null);
    log(`[${opt} ${v} 200%]`, '文', `「${words}」`, fmt(text), '円', fmt(circle), '名前', fmt(c?.label), 'キャンバス', fmt(canvas),
      'タブ上端', Math.round(tabsTop), '中心のずれ', c?.off, 'data-empty', row, 'まとめ', await summaryText(), '判定', ng.length ? ng : '重なりなし');
    await shot(`demo1-empty-${v === '同心円' ? 'concentric' : 'network'}-200`);
  }
  log('監視', watch);
}

// ------------------------------------------------------------------ bousai（見せること 2。承認の後の状態で開く）
if (mode === 'bousai') {
  await page.goto(BASE);
  await login('山田 太郎');
  log('キャンバス', await canvasSize(), '表示', await viewNow(), 'まとめ', await summaryText());
  const pr = await pressNode('防災テックの会');
  log('防災テックの会を押す', pr, '選択', await selectedName(), '詳細', await detailTitle());
  await closeSheet();
  await wait(500);
  const r = await page.evaluate(() => {
    const c = document.querySelector('.graph-canvas');
    const cy = c._cyreg.cy;
    const rc = c.getBoundingClientRect();
    const g = cy.nodes().toArray().find((x) => x.data('name') === '防災テックの会');
    const box = (bb) => ({ x: rc.left + bb.x1, y: rc.top + bb.y1, width: bb.w, height: bb.h });
    const lb = g.renderedBoundingBox({ includeNodes: false, includeEdges: false, includeLabels: true });
    const others = [];
    for (const n of cy.nodes().toArray()) {
      if (n === g || n.hasClass('ring-guide')) continue;
      const hop = n.data('isCenter') === true ? 0 : n.data('isGroup') === true ? -1 : Number(n.data('hop'));
      if (hop !== 0 && hop !== 1) continue;
      const nb = n.renderedBoundingBox({ includeNodes: true, includeEdges: false, includeLabels: false });
      const nl = n.hasClass('label-hidden') ? null : n.renderedBoundingBox({ includeNodes: false, includeEdges: false, includeLabels: true });
      others.push({ name: String(n.data('name')), node: box(nb), label: nl && nl.w > 0 ? box(nl) : null });
    }
    return { selected: g.hasClass('is-selected'), label: box(lb), others, model: [Math.round(g.position('x')), Math.round(g.position('y'))] };
  });
  const hits = [];
  for (const o of r.others) {
    if (hitRect(r.label, o.node)) hits.push(`${o.name}の点`);
    if (o.label && hitRect(r.label, o.label)) hits.push(`${o.name}の名前`);
  }
  log('[シートを閉じた後] 選択', r.selected, 'モデルの位置', r.model, '名前の箱', fmt(r.label), '比べた点', r.others.length, '重なり', hits.length ? hits : 'なし');
  await shot('demo2-bousai-after-accept');
  await press(page.getByRole('button', { name: '全体を表示' }));
  await wait(900);
  const lb2 = await page.evaluate(() => {
    const c = document.querySelector('.graph-canvas');
    const g = c._cyreg.cy.nodes().toArray().find((x) => x.data('name') === '防災テックの会');
    const rc = c.getBoundingClientRect();
    const bb = g.renderedBoundingBox({ includeNodes: false, includeEdges: false, includeLabels: true });
    return { x: rc.left + bb.x1, y: rc.top + bb.y1, width: bb.w, height: bb.h };
  });
  log('[全体を表示の後] 名前の箱', fmt(lb2), await nameCounts());
  await shot('demo2-bousai-after-accept-fit');
  log('監視', watch);
}

// ------------------------------------------------------------------ s6pc（Sprint 6 の会の手順 0〜3。PC）
if (mode === 's6pc') {
  await page.goto(BASE);
  await login('山田 太郎');
  log('0 開いた時', await canvasSize(), 'まとめ', await summaryText(), 'お知らせ', await unread());
  await fold();
  log('0 たたんだ後', await canvasSize(), '表示', await viewNow());
  await shot('s6demo-0-collapsed');
  await view('ネットワーク');
  log('1 ネットワーク', await canvasSize(), '輪の目安', await ringCount(), await nameCounts());
  await shot('s6demo-1-network');
  await view('同心円');
  log('1 同心円に戻す', '輪の目安', await ringCount(), await nameCounts());
  await view('ネットワーク');
  for (const name of ['鈴木 一郎', '坂本 航']) {
    const pr = await pressNode(name);
    const sim = await page.locator('#detail').innerText().then((t) => (t.match(/似ている度[^\n]*\n?[^\n]*/) ?? [''])[0].replace(/\s+/g, ' '));
    log('2a 選ぶ', name, pr, '選択', await selectedName(), '詳細', await detailTitle(), sim);
    await shot(`s6demo-2a-${name === '鈴木 一郎' ? 'suzuki' : 'sakamoto'}`);
  }
  await unfold();
  log('2b 防災', await find('防災'), await canvasSize(), await candidates());
  const list = await page.locator('ul[aria-labelledby="search-peers-title"] > li').allInnerTexts();
  log('2b 探した結果', list.map((t) => t.split('\n')[0]));
  await shot('s6demo-2b-bosai-open');
  await fold();
  log('2c たたみ直す', await canvasSize(), await candidates());
  await shot('s6demo-2c-bosai-collapsed');
  // 3: 山田 太郎 → 佐藤 花子 に申請 → 佐藤 花子 で承認
  await unfold();
  await find('データ分析');
  await press(page.locator('ul[aria-labelledby="search-peers-title"]').getByRole('button', { name: /^佐藤 花子/ }));
  await wait(700);
  const cs = page.locator('#detail section.connect');
  await press(cs.getByRole('button', { name: 'つながりを申請する' }));
  await cs.getByLabel(/^メッセージ/).fill('デモの通しです。');
  const sent = page.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/v1/connection-requests');
  await press(cs.getByRole('button', { name: '申請を送る' }));
  log('3 申請', (await sent).status(), '表示', await viewNow());
  await logout();
  await login('佐藤 花子');
  log('3 佐藤 花子 でログイン', await canvasSize(), '表示', await viewNow());
  await fold();
  await view('ネットワーク');
  const before = await positionsByName();
  log('3 承認の前', await canvasSize(), 'まとめ', await summaryText(), await nameCounts());
  await shot('s6demo-3-before');
  await page.getByRole('banner').getByRole('button', { name: /^お知らせ/ }).click();
  await wait(600);
  const item = page.locator('li.notice', { hasText: '山田 太郎さんから、つながりの申請が届きました。' });
  const acc = page.waitForResponse((r) => r.request().method() === 'POST' && /\/accept$/.test(new URL(r.url()).pathname));
  const net = page.waitForResponse((r) => /\/network$/.test(new URL(r.url()).pathname));
  await item.getByRole('button', { name: '承認する' }).click();
  log('3 承認', (await acc).status(), '取り直し', (await net).status());
  await wait(1200);
  await page.locator('#detail').getByRole('button', { name: '閉じる' }).click();
  await wait(600);
  const after = await positionsByName();
  const moved = Object.keys(before)
    .filter((k) => after[k])
    .map((k) => Math.hypot(after[k][0] - before[k][0], after[k][1] - before[k][1]))
    .sort((a, b) => a - b);
  log('3 承認の後', '表示', await viewNow(), '輪の目安', await ringCount(), 'まとめ', await summaryText(),
    '動いた 平均', Math.round(moved.reduce((s, v) => s + v, 0) / moved.length), '最大', Math.round(moved.at(-1)), await nameCounts());
  await shot('s6demo-3-after');
  log('監視', watch);
}

// ------------------------------------------------------------------ s6sp（Sprint 6 の会の手順 4。スマホ）
if (mode === 's6sp') {
  await page.goto(BASE);
  await login('山田 太郎');
  const legend = await page.locator('.graph-legend-toggle__summary').boundingBox();
  const sw = await switcher().boundingBox();
  log('4 図の見方', fmt(legend), '切り替え', fmt(sw), '同じ行', !!legend && !!sw && hitRect({ ...legend, x: 0, width: width }, sw), '重なり', !!legend && !!sw && hitRect(legend, sw), 'キャンバス', await canvasSize());
  await view('ネットワーク');
  log('4 ネットワーク', '輪の目安', await ringCount(), await nameCounts());
  await shot('s6demo-4-network');
  const pr = await pressNode('坂本 航');
  log('4 坂本 航 をタップ', pr, '選択', await selectedName(), '詳細', await detailTitle());
  await shot('s6demo-4-select-sheet');
  await view('同心円');
  log('4 シートを開いたまま同心円', '輪の目安', await ringCount(), '選択', await selectedName(), '詳細', await detailTitle(), 'シート', await page.locator('#detail .sheet__close').isVisible());
  await shot('s6demo-4-sheet-concentric');
  await view('ネットワーク');
  log('4 シートを開いたままネットワーク', '輪の目安', await ringCount(), '選択', await selectedName(), '詳細', await detailTitle(), 'シート', await page.locator('#detail .sheet__close').isVisible());
  await closeSheet();
  log('4 防災', await find('防災'));
  await tab('つながり');
  log('4 防災 ネットワーク', await candidates());
  log('監視', watch);
}

await browser.close();
