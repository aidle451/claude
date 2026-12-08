// Sprint 7 サイクル1 の動作確認（tester）。この回に新しく書いた確かめ用（ほかの回のスクリプトは使い回さない）。
// 実行: docker compose run --rm --entrypoint node e2e e2e/manual/s7c1-check.mjs <mode> <幅> <高さ> <画素比> <mobile 1|0> [opt]
//   mode: empty（T7-5 の空の文。opt=100|200）・realempty（つながりの無い人の実データ。opt=名前）・bousai（T7-6）
//         total（T7-2 の全体。opt=回数）・layout（T7-2-05）・states（読み込み中・エラーの文とまとめ）
// 決まり: page.evaluate は数・文字・真偽・座標だけを返す。図の点は座標の本物の押下で選ぶ。Cookie は書き出さない・表示しない。
import { chromium, request as pwRequest } from '@playwright/test';

const [mode, w, h, dpr, mob, optArg] = process.argv.slice(2);
const width = Number(w);
const height = Number(h);
const isMobile = mob === '1';
const opt = optArg ?? '';
const BASE = 'http://web:5173';
const IMG = '/app/docs/sprints/img';
const kind = isMobile ? 'sp' : 'pc';
const log = (...args) =>
  console.log(args.map((v) => (typeof v === 'string' ? v : JSON.stringify(v))).join(' '));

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
const shot = async (name) => {
  const file = `${IMG}/sprint-7-c1-${name}-${kind}.png`;
  await page.screenshot({ path: file });
  log('写し', file.replace('/app/', ''));
};
async function tab(name) {
  await page.getByRole('navigation', { name: '画面の切り替え' }).getByRole('button', { name: new RegExp(`^${name}`) }).tap();
  await wait(350);
}
async function login(name) {
  await page.getByRole('heading', { name: 'デモユーザーを選んでログイン' }).waitFor();
  await page.getByLabel('名前・所属で絞り込む').fill(name.split(' ')[0]);
  await pressEl(page.locator('.login-card').getByRole('button', { name: new RegExp(`^${name}`) }));
  await page.locator('#graph-center-title').filter({ hasText: `中心: ${name}（あなた）` }).waitFor();
  await page.waitForFunction(() => !!document.querySelector('.graph-canvas')?._cyreg?.cy);
  await wait(900);
}
const guides = () =>
  page.evaluate(() => document.querySelector('.graph-canvas')?._cyreg?.cy?.nodes('.ring-guide').length ?? -1);
async function chooseView(name) {
  await pressEl(page.locator('.graph-stage').getByRole('radiogroup', { name: '図の表示' }).getByText(name, { exact: true }));
  const want = name === '同心円' ? 3 : 0;
  for (let i = 0; i < 80; i += 1) {
    if ((await guides()) === want) break;
    await wait(50);
  }
  await wait(500);
}
async function closeSheet() {
  if (!isMobile) return;
  const close = page.locator('#detail .sheet__close');
  if (await close.isVisible()) {
    await close.tap();
    await wait(450);
  }
}
async function setFont(f) {
  await page.evaluate((v) => {
    document.getElementById('s7c1-font')?.remove();
    if (v === 200) {
      const s = document.createElement('style');
      s.id = 's7c1-font';
      s.textContent = 'html { font-size: 200% }';
      document.head.appendChild(s);
    }
  }, f);
  await wait(700);
}
const fmt = (b) => (b ? `x${Math.round(b.x)}〜${Math.round(b.x + b.width)} y${Math.round(b.y)}〜${Math.round(b.y + b.height)}` : 'なし');
const overlapRect = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const overlapCircle = (c, b) => {
  const nx = Math.max(b.x, Math.min(c.cx, b.x + b.width));
  const ny = Math.max(b.y, Math.min(c.cy, b.y + b.height));
  return Math.hypot(c.cx - nx, c.cy - ny) < c.r;
};
/** 中心の点（画面の座標の円）と名前の箱 */
const centerShapes = () =>
  page.evaluate(() => {
    const canvas = document.querySelector('.graph-canvas');
    const n = canvas?._cyreg?.cy?.nodes().toArray().find((x) => x.data('isCenter') === true);
    if (!n) return null;
    const rc = canvas.getBoundingClientRect();
    const p = n.renderedPosition();
    const bb = n.renderedBoundingBox({ includeNodes: false, includeEdges: false, includeLabels: true });
    const hidden = n.hasClass('label-hidden');
    return {
      cx: rc.left + Number(p.x),
      cy: rc.top + Number(p.y),
      r: Number(n.renderedWidth()) / 2,
      canvasCenter: [rc.left + rc.width / 2, rc.top + rc.height / 2],
      label: hidden || !(bb.w > 0) ? null : { x: rc.left + bb.x1, y: rc.top + bb.y1, width: bb.w, height: bb.h },
    };
  });
const summaryState = () =>
  page.evaluate(() => {
    const row = document.querySelector('.graph-summary-row');
    const dl = document.querySelector('.graph-summary');
    const em = document.querySelector('.graph-summary__empty');
    const vis = (el) => {
      if (!el) return '無し';
      const b = el.getBoundingClientRect();
      return b.width > 2 && b.height > 2 ? `見える(${Math.round(b.height)}px)` : '隠れている';
    };
    return {
      dataEmpty: row?.getAttribute('data-empty') ?? null,
      まとめ: vis(dl),
      まとめの文: dl?.textContent?.replace(/\s+/g, ' ').trim().slice(0, 60) ?? null,
      空の文: em ? `${vis(em)} ${em.textContent} aria-hidden=${em.getAttribute('aria-hidden')}` : '無し',
      帯の文: vis(document.querySelector('.graph-message .graph-message__empty')),
    };
  });

/** 空の文・中心・図の見方・切り替え・下のタブの箱を測る */
async function measureEmpty(label, wanted) {
  await wait(600);
  const sel = isMobile ? '.graph-summary__empty' : '.graph-message .graph-message__empty';
  const text = await page.locator(sel).boundingBox();
  const textStr = await page.locator(sel).textContent().catch(() => null);
  const c = await centerShapes();
  const canvas = await page.locator('.graph-canvas').boundingBox();
  const sw = await page.locator('.graph-stage').getByRole('radiogroup', { name: '図の表示' }).boundingBox();
  const legend = isMobile ? await page.locator('.graph-legend-toggle__summary').boundingBox() : null;
  const tabs = isMobile ? await page.getByRole('navigation', { name: '画面の切り替え' }).boundingBox() : null;
  const tabsTop = tabs?.y ?? height;
  const ng = [];
  if (textStr !== wanted) ng.push(`文が違う「${textStr}」`);
  if (!text || !c) ng.push('箱が取れない');
  else {
    if (overlapCircle(c, text)) ng.push('文が中心の円に重なる');
    if (c.label && overlapRect(text, c.label)) ng.push('文が中心の名前に重なる');
    if (text.y < 0 || text.y + text.height > tabsTop) ng.push('文が画面・タブにかかる');
    if (c.cy + c.r > tabsTop) ng.push('中心の円が下のタブにかかる');
    if (c.label && c.label.y + c.label.height > tabsTop) ng.push('中心の名前が下のタブにかかる');
    if (!c.label) ng.push('中心の名前が出ていない');
    if (sw && overlapRect(text, sw)) ng.push('文が切り替えに重なる');
    if (legend && overlapRect(text, legend)) ng.push('文が図の見方に重なる');
    if (legend && sw && overlapRect(legend, sw)) ng.push('図の見方と切り替えが重なる');
  }
  const circle = c ? { x: c.cx - c.r, y: c.cy - c.r, width: 2 * c.r, height: 2 * c.r } : null;
  log(`[${label}]`, '文', fmt(text), '円', fmt(circle), '名前', fmt(c?.label), 'キャンバス', fmt(canvas), 'タブ上端', Math.round(tabsTop),
    '中心のずれ', c ? [Math.round(c.cx - c.canvasCenter[0]), Math.round(c.cy - c.canvasCenter[1])] : null,
    '図の見方', fmt(legend), '切り替え', fmt(sw), 'まとめ', await summaryState(), '判定', ng.length ? ng : '重なりなし');
  return ng;
}

// ------------------------------------------------------------------ empty（T7-5。応答の差し替え）
if (mode === 'empty') {
  const font = Number(opt || '100');
  const emptyFor = new Set(['山田 太郎']);
  await page.route(/\/api\/v1\/peers\/[^/]+\/network/, async (route) => {
    const res = await route.fetch();
    const body = await res.json();
    const center = body.nodes?.find((n) => n.id === body.center);
    if (res.status() !== 200 || !center || !emptyFor.has(center.name)) return route.fulfill({ response: res });
    return route.fulfill({
      response: res,
      json: { ...body, nodes: [{ ...center, degree: 0 }], edges: [], groups: [], memberships: [], groupConnections: [], groupGroupConnections: [] },
    });
  });
  await page.goto(BASE);
  await login('山田 太郎');
  await setFont(font);
  const all = [];
  for (const view of ['同心円', 'ネットワーク']) {
    await chooseView(view);
    all.push(...(await measureEmpty(`自分 ${view} ${font}%`, 'あなたには、まだつながりがありません')));
    await shot(`empty-self-${view === '同心円' ? 'concentric' : 'network'}-${font}`);
  }
  const statusCount = await page.getByRole('status').filter({ hasText: 'あなたには、まだつながりがありません' }).count();
  const snap = await page.locator('.graph-pane').ariaSnapshot();
  log('読み上げ: role=status で空の文', statusCount, '件。ペインの読み上げの木での出現数', (snap.match(/まだつながりがありません/g) ?? []).length);
  // 状態の変化: つながりのある人（橋本 さくら。差し替えなし）を中心にする → まとめに戻る → 自分に戻す → 空の文
  const showPerson = async (name) => {
    if (isMobile) await tab('探す・一覧');
    const list = page.locator('details.graph-people');
    if ((await list.getAttribute('open')) === null) await pressEl(list.locator('summary'));
    await pressEl(list.getByRole('button', { name: new RegExp(`^${name}`) }).first());
    await wait(700);
    await pressEl(page.locator('#detail').getByRole('button', { name: 'この人のつながりを見る' }));
    await page.locator('#graph-center-title').filter({ hasText: `中心: ${name}さん` }).waitFor();
    await wait(1000);
  };
  // 自分が空なので一覧に人は出ない。探すで出す（1次の人は探すに出ないので 1次でない人）
  const searchShow = async (name) => {
    if (isMobile) await tab('探す・一覧');
    const form = page.getByRole('search');
    await form.getByLabel('キーワード').fill(name.split(' ')[0]);
    await pressEl(form.getByRole('button', { name: '探す', exact: true }));
    await wait(900);
    await pressEl(page.locator('ul[aria-labelledby="search-peers-title"]').getByRole('button', { name: new RegExp(`^${name}`) }));
    await wait(800);
    await pressEl(page.locator('#detail').getByRole('button', { name: 'この人のつながりを見る' }));
    await page.locator('#graph-center-title').filter({ hasText: `中心: ${name}さん` }).waitFor();
    await wait(1200);
  };
  void showPerson;
  await searchShow('橋本 さくら');
  log('[状態] 橋本 さくら が中心（つながりあり。差し替えなし）', await summaryState());
  await shot(`empty-change-hashimoto-${font}`);
  await pressEl(page.getByRole('button', { name: '自分を中心に戻す' }));
  await page.locator('#graph-center-title').filter({ hasText: '中心: 山田 太郎（あなた）' }).waitFor();
  await wait(1200);
  log('[状態] 自分に戻す（空）', await summaryState());
  // ほかの人が中心の空（橋本 さくら）
  emptyFor.add('橋本 さくら');
  await searchShow('橋本 さくら');
  for (const view of ['ネットワーク', '同心円']) {
    await chooseView(view);
    await closeSheet();
    all.push(...(await measureEmpty(`橋本 さくら ${view} ${font}%`, '橋本 さくらさんには、まだつながりがありません')));
    await shot(`empty-other-${view === '同心円' ? 'concentric' : 'network'}-${font}`);
  }
  // 記録: 中心の点を選んでシートが開いた時
  if (isMobile) {
    const c = await centerShapes();
    await page.touchscreen.tap(c.cx, c.cy);
    await wait(900);
    const sheet = await page.locator('#detail').boundingBox();
    log('[記録 シートを開いた時]', '詳細', await page.locator('#detail h3').first().textContent().catch(() => null), 'シート', fmt(sheet));
    await measureEmpty(`記録 シート開 橋本 さくら 同心円 ${font}%`, '橋本 さくらさんには、まだつながりがありません');
    await shot(`empty-other-sheet-${font}`);
    await closeSheet();
  }
  // 取り直し（空のまま再読み込み）
  await page.reload();
  await page.locator('#graph-center-title').waitFor();
  await wait(1500);
  await setFont(font);
  log('[状態] 読み込み直し後（自分が中心・空）', await summaryState());
  log('必須の判定', all.length ? all : '全部 重なりなし');
  log('監視', problems);
}

// ------------------------------------------------------------------ realempty（つながりの無い人の実データ。DB で線を外した人）
if (mode === 'realempty') {
  const name = opt;
  await page.goto(BASE);
  await login(name);
  await setFont(200);
  log('[実データ 空]', await summaryState());
  await measureEmpty(`実データ ${name} 同心円 200%`, 'あなたには、まだつながりがありません');
  await shot('realempty-before-200');
  // 別の文脈で 山田 太郎 から申請する（Cookie はこの文脈の中だけ）
  const api = await pwRequest.newContext({ baseURL: BASE });
  const peers = (await (await api.get('/api/v1/peers')).json()).peers;
  const id = (n) => peers.find((p) => p.name === n).id;
  await api.post('/api/v1/session', { data: { peerId: id('山田 太郎') } });
  const sent = await api.post('/api/v1/connection-requests', { data: { toPeerId: id(name), message: '動作確認です' } });
  log('申請', sent.status());
  await api.dispose();
  // 画面で承認（お知らせから）
  await wait(500);
  if (isMobile) await tab('お知らせ');
  else await page.getByRole('banner').getByRole('button', { name: /^お知らせ/ }).click();
  await wait(1200);
  const item = page.locator('li.notice', { hasText: '山田 太郎さんから、つながりの申請が届きました。' });
  const acc = page.waitForResponse((r) => r.request().method() === 'POST' && /\/accept$/.test(new URL(r.url()).pathname));
  await pressEl(item.getByRole('button', { name: '承認する' }));
  log('承認', (await acc).status());
  await wait(1500);
  if (isMobile) await tab('つながり');
  else await page.locator('#detail').getByRole('button', { name: '閉じる' }).click().catch(() => {});
  await wait(1200);
  log('[承認の後]', await summaryState(), '中心', await centerShapes().then((c) => (c ? [Math.round(c.cx), Math.round(c.cy)] : null)));
  await shot('realempty-after-accept-200');
  log('監視', problems);
}

// ------------------------------------------------------------------ bousai（T7-6。山田 太郎 と 佐藤 花子 をつないだ後）
if (mode === 'bousai') {
  const api = await pwRequest.newContext({ baseURL: BASE });
  const peers = (await (await api.get('/api/v1/peers')).json()).peers;
  const id = (n) => peers.find((p) => p.name === n).id;
  await api.post('/api/v1/session', { data: { peerId: id('山田 太郎') } });
  const sent = await api.post('/api/v1/connection-requests', { data: { toPeerId: id('佐藤 花子'), message: '動作確認です' } });
  const reqId = (await sent.json()).id;
  await api.post('/api/v1/session', { data: { peerId: id('佐藤 花子') } });
  const acc = await api.post(`/api/v1/connection-requests/${reqId}/accept`, { data: {} });
  log('申請', sent.status(), '承認', acc.status());
  await api.dispose();
  await page.goto(BASE);
  await login('山田 太郎');
  log('キャンバス', await page.locator('.graph-canvas').boundingBox().then(fmt), '表示', await guides() === 3 ? '同心円' : 'ネットワーク');
  await shot('bousai-before-select-375x812');
  const target = await page.evaluate(() => {
    const canvas = document.querySelector('.graph-canvas');
    const n = canvas._cyreg.cy.nodes().toArray().find((x) => x.data('name') === '防災テックの会');
    const rc = canvas.getBoundingClientRect();
    const p = n.renderedPosition();
    return { x: rc.left + Number(p.x), y: rc.top + Number(p.y), model: [Math.round(n.position('x')), Math.round(n.position('y'))] };
  });
  log('防災テックの会の四角', target);
  await page.touchscreen.tap(target.x, target.y);
  await wait(900);
  await closeSheet();
  await wait(600);
  const measureBousai = async (tag) => {
  const r = await page.evaluate(() => {
    const canvas = document.querySelector('.graph-canvas');
    const cy = canvas._cyreg.cy;
    const rc = canvas.getBoundingClientRect();
    const g = cy.nodes().toArray().find((x) => x.data('name') === '防災テックの会');
    const box = (bb) => ({ x: rc.left + bb.x1, y: rc.top + bb.y1, width: bb.w, height: bb.h });
    const lb = g.renderedBoundingBox({ includeNodes: false, includeEdges: false, includeLabels: true });
    const others = [];
    for (const n of cy.nodes().toArray()) {
      if (n === g || n.hasClass('ring-guide')) continue;
      const hop = n.data('isCenter') === true ? 0 : n.data('isGroup') === true ? -1 : Number(n.data('hop'));
      if (!(hop === 0 || hop === 1)) continue;
      const nb = n.renderedBoundingBox({ includeNodes: true, includeEdges: false, includeLabels: false });
      const nl = n.hasClass('label-hidden') ? null : n.renderedBoundingBox({ includeNodes: false, includeEdges: false, includeLabels: true });
      others.push({ name: String(n.data('name')), hop, node: box(nb), label: nl && nl.w > 0 ? box(nl) : null });
    }
    return {
      selected: g.hasClass('is-selected'),
      labelHidden: g.hasClass('label-hidden'),
      classes: g.classes().filter((c) => c.startsWith('label')),
      label: box(lb),
      others,
      tabsTop: document.querySelector('nav[aria-label="画面の切り替え"]')?.getBoundingClientRect().top ?? null,
    };
  });
  const hits = [];
  for (const o of r.others) {
    if (overlapRect(r.label, o.node)) hits.push(`${o.name}（${o.hop}次）の点`);
    if (o.label && overlapRect(r.label, o.label)) hits.push(`${o.name}（${o.hop}次）の名前`);
  }
  log(`[${tag}] 防災テックの会 選択`, r.selected, '名前の印', r.classes, '名前の箱', fmt(r.label), 'タブ上端', r.tabsTop,
    '比べた点', r.others.map((o) => `${o.name}:${o.hop}`).join('・'), '重なり', hits.length ? hits : 'なし');
  };
  await measureBousai('シートを閉じた後');
  await shot('bousai-after-demo-375x812');
  await pressEl(page.getByRole('button', { name: '全体を表示' }));
  await wait(900);
  await measureBousai('全体を表示の後');
  await shot('bousai-after-demo-fit-375x812');
  log('監視', problems);
}

// ------------------------------------------------------------------ total（T7-2-02 の全体。before.md §1.2 と同じ手順を新しく書いた）
if (mode === 'total') {
  const rounds = Number(opt || '5');
  await page.goto(BASE);
  await login('山田 太郎');
  await chooseView('ネットワーク');
  await pressEl(page.getByRole('button', { name: '全体を表示' }));
  await wait(800);
  const ids = await page.evaluate(() => {
    const cy = document.querySelector('.graph-canvas')._cyreg.cy;
    const me = cy.nodes().toArray().find((n) => n.data('isCenter') === true);
    const sk = cy.nodes().toArray().find((n) => n.data('name') === '坂本 航');
    return { me: String(me.id()), sk: String(sk.id()) };
  });
  const arm = (target) =>
    page.evaluate((t) => {
      const cy = document.querySelector('.graph-canvas')._cyreg.cy;
      const sig = () =>
        cy
          .nodes()
          .toArray()
          .map((n) => `${n.id()}:${n.position('x').toFixed(1)},${n.position('y').toFixed(1)}`)
          .join('|');
      const sig0 = sig();
      window.__s7 = { done: null, ticks: [], maxGap: 0 };
      let last = performance.now();
      const timer = setInterval(() => {
        const now = performance.now();
        window.__s7.maxGap = Math.max(window.__s7.maxGap, now - last);
        last = now;
        const c = document.querySelector('.graph-canvas')?._cyreg?.cy;
        if (!c) return;
        const n = c.getElementById(t);
        if (n.empty() || n.data('isCenter') !== true) return;
        if (n.position('x') !== 0 || n.position('y') !== 0) return;
        if (sig() === sig0) return;
        window.__s7.done = now;
        clearInterval(timer);
      }, 5);
    }, target);
  const collect = (target) =>
    page.evaluate((t) => {
      const es = performance.getEntriesByType('resource').filter((e) => e.name.includes(`/peers/${t}/network`));
      const e = es.at(-1);
      return { done: window.__s7.done, end: e?.responseEnd ?? null, gap: Math.round(window.__s7.maxGap) };
    }, target);
  const waitDone = async () => {
    for (let i = 0; i < 200; i += 1) {
      if (await page.evaluate(() => window.__s7.done !== null)) return;
      await wait(25);
    }
    throw new Error('位置が替わらない');
  };
  const res = { 坂本航へ: [], 自分へ: [] };
  for (let i = 0; i < rounds; i += 1) {
    // 坂本 航を選ぶ
    if (isMobile) {
      await tab('探す・一覧');
      const list = page.locator('details.graph-people');
      if ((await list.getAttribute('open')) === null) await pressEl(list.locator('summary'));
      await pressEl(list.getByRole('button', { name: /^坂本 航/ }).first());
    } else {
      const p = await page.evaluate((t) => {
        const canvas = document.querySelector('.graph-canvas');
        const rc = canvas.getBoundingClientRect();
        const q = canvas._cyreg.cy.getElementById(t).renderedPosition();
        return { x: rc.left + q.x, y: rc.top + q.y };
      }, ids.sk);
      await page.mouse.click(p.x, p.y);
    }
    await wait(800);
    await page.evaluate(() => performance.clearResourceTimings());
    await arm(ids.sk);
    await pressEl(page.locator('#detail').getByRole('button', { name: 'この人のつながりを見る' }));
    await waitDone();
    const a = await collect(ids.sk);
    res.坂本航へ.push({ v: Number((a.done - a.end).toFixed(1)), gap: a.gap });
    await wait(1500);
    await page.evaluate(() => performance.clearResourceTimings());
    await arm(ids.me);
    await pressEl(page.getByRole('button', { name: '自分を中心に戻す' }));
    await waitDone();
    const b = await collect(ids.me);
    res.自分へ.push({ v: Number((b.done - b.end).toFixed(1)), gap: b.gap });
    await wait(1500);
    if (!isMobile) {
      await pressEl(page.getByRole('button', { name: '全体を表示' }));
      await wait(600);
    }
  }
  const med = (xs) => {
    const s = [...xs].sort((x, y) => x - y);
    return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
  };
  for (const [k, xs] of Object.entries(res)) {
    const vs = xs.map((x) => x.v);
    log(`T72 ${kind} ${width}x${height} ${k}`, '中央値', med(vs), '最小', Math.min(...vs), '最大', Math.max(...vs), '各回', vs.join('・'), '読みの間隔の最大', xs.map((x) => x.gap).join('・'));
  }
  log('キャンバス', await page.locator('.graph-canvas').boundingBox().then(fmt), '輪の目安', await guides());
  log('監視', problems);
}

// ------------------------------------------------------------------ layout（T7-2-05。S2-3-63 と同じ測り方）
if (mode === 'layout') {
  await page.goto(BASE);
  await login('山田 太郎');
  const all = [];
  for (let round = 0; round < 3; round += 1) {
    if (round > 0) {
      await page.reload();
      await page.locator('#graph-center-title').waitFor();
      await wait(1500);
    }
    const fn = await page.evaluate(async () => {
      const me = await (await fetch('/api/v1/me')).json();
      const pid = me.peer?.id ?? me.id;
      const net = await (await fetch(`/api/v1/peers/${pid}/network?depth=3`)).json();
      const mod = await import('/src/graph/network-layout.ts');
      const times = [];
      for (let i = 0; i < 6; i += 1) {
        const copy = JSON.parse(JSON.stringify(net));
        const t0 = performance.now();
        mod.networkPositions(copy);
        times.push(Number((performance.now() - t0).toFixed(2)));
      }
      return { nodes: net.nodes.length, groups: net.groups?.length ?? -1, times };
    });
    all.push(...fn.times);
    log(`配置 回${round + 1}`, fn);
  }
  const s = [...all].sort((a, b) => a - b);
  log('配置の計算 18回', '中央値', (s[8] + s[9]) / 2, '最小', s[0], '最大', s.at(-1));
  log('監視', problems);
}

// ------------------------------------------------------------------ states（異常系: 読み込み中・エラー・再試行。空の図とつながりのある図）
if (mode === 'states') {
  let hold = 0;
  let fail = false;
  const emptySelf = opt === 'empty';
  await page.route(/\/api\/v1\/peers\/[^/]+\/network/, async (route) => {
    if (fail) return route.fulfill({ status: 503, json: { code: 'DB_UNAVAILABLE', message: 'データベースに接続できません' } });
    if (hold) await new Promise((r) => setTimeout(r, hold));
    const res = await route.fetch();
    const body = await res.json();
    const center = body.nodes?.find((n) => n.id === body.center);
    if (!emptySelf || !center || center.name !== '山田 太郎') return route.fulfill({ response: res });
    return route.fulfill({
      response: res,
      json: { ...body, nodes: [{ ...center, degree: 0 }], edges: [], groups: [], memberships: [], groupConnections: [], groupGroupConnections: [] },
    });
  });
  const view = async (label) => {
    const r = await page.evaluate(() => {
      const c = document.querySelector('.graph-canvas')?.getBoundingClientRect();
      const t = (sel) => document.querySelector(sel)?.textContent?.replace(/\s+/g, ' ').trim().slice(0, 50) ?? null;
      const rel = (sel) => {
        const el = document.querySelector(sel);
        if (!el || !c) return null;
        const b = el.getBoundingClientRect();
        return b.height > 0 ? Math.round(b.top - c.top) : null;
      };
      return {
        状態の文: t('.graph-state .status__message'),
        状態の箱: rel('.graph-state'),
        文: rel('.graph-state .status__message'),
        ボタン: t('.graph-state button'),
        まとめの読み込み: t('.graph-summary__loading'),
      };
    });
    log(`[${label}]`, r, 'まとめ', await summaryState());
  };
  await page.goto(BASE);
  hold = 3000;
  await page.getByLabel('名前・所属で絞り込む').fill('山田');
  await pressEl(page.locator('.login-card').getByRole('button', { name: /^山田 太郎/ }));
  await wait(1200);
  await view('読み込み中（ログインの直後）');
  await shot(`states-loading${emptySelf ? '-empty' : ''}`);
  await wait(3500);
  hold = 0;
  await view('読み込んだ後');
  fail = true;
  await page.reload();
  await wait(2500);
  await view('エラー 503（読み込み直し）');
  await shot(`states-error${emptySelf ? '-empty' : ''}`);
  fail = false;
  const retry = page.locator('.graph-state button').first();
  if (await retry.isVisible().catch(() => false)) {
    await pressEl(retry);
    await wait(2500);
  } else log('もう一度のボタンが見えない');
  await view('もう一度の後');
  await shot(`states-retry${emptySelf ? '-empty' : ''}`);
  log('監視', problems);
}

// ------------------------------------------------------------------ side（T7-7。たたむ・開くの名前）
if (mode === 'side') {
  await page.goto(BASE);
  await login('山田 太郎');
  const fold = page.getByRole('button', { name: '探す・一覧をたたむ', exact: true });
  log('たたむ 名前の一致', await fold.count(), '見える文字', await fold.innerText(), 'aria-label', await fold.getAttribute('aria-label'));
  await fold.click();
  await wait(700);
  const open = page.getByRole('button', { name: '探す・一覧を開く', exact: true });
  log('開く 名前の一致', await open.count(), '見える文字', await open.innerText(), 'aria-expanded', await open.getAttribute('aria-expanded'));
  log('読み上げの木', (await open.ariaSnapshot()).replace(/\n/g, ' '));
  await shot('side-folded');
  await open.click();
  await wait(700);
  log('戻した後 たたむ', await fold.count());
  log('監視', problems);
}

await browser.close();
