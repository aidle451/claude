// Sprint 6 サイクル2 の動作確認（直した所の確かめ）。この回に新しく書いた確かめ用（前のスクリプトは使い回さない）。
// 実行: docker compose run --rm --entrypoint node e2e e2e/manual/s6c2-check.mjs <mode> <幅> <高さ> <画素比> <mobile 1|0> [追加]
//   mode: centerlabel（選んだ後の中心の名前。VIEW=ネットワーク|同心円、追加 collapsed は PC の左をたたむ）
//         states（スマホの状態の文と「図の見方」・切り替えの重なり。追加 200 で文字 200%）
//         names（名前の数と「防災」の後の候補の名前。追加 collapsed）
//         recenter（ネットワーク表示のまま中心を替えた時の時間）
//         taps（スマホでタップで選べる点の数。VIEW=ネットワーク|同心円）
//         flow（正常系の通し: 切り替え・選択・探す・申請・承認）
// 決まり（手順書 §0）: page.evaluate は数・文字・真偽・座標だけを返す。合成の tap は使わない。図の点は座標の本物の押下で選ぶ。
// Cookie はブラウザの文脈の中だけにあり、書き出さない。
import { chromium } from '@playwright/test';
import fs from 'node:fs';

const [mode, w, h, dpr, mob, extra] = process.argv.slice(2);
const width = Number(w);
const height = Number(h);
const isMobile = mob === '1';
const opt = extra ?? '';
const VIEW = process.env.VIEW || 'ネットワーク';
const BASE = 'http://web:5173';
const IMG = '/app/docs/sprints/img';
const OUT = '/app/.playwright-mcp/s6c2';
fs.mkdirSync(OUT, { recursive: true });
const kind = isMobile ? 'sp' : 'pc';
const size = `${width}x${height}`;
const viewTag = VIEW === '同心円' ? 'concentric' : 'network';
const ROMA = { '三浦 愛': 'miura', '斎藤 悠斗': 'saito', '渡辺 葵': 'watanabe', '松本 彩': 'matsumoto', '小林 美咲': 'kobayashi', '金子 舞': 'kaneko', 'まちの実証実験ラボ': 'g-machi', '試合の日をもっと楽しく': 'g-shiai', '鈴木 一郎': 'suzuki', '坂本 航': 'sakamoto' };
const roma = (n) => ROMA[n] ?? 'x' + Buffer.from(n).toString('hex').slice(0, 8);
const shot = (name) => `${IMG}/sprint-6-C2-${name}-${size}-dpr${dpr}${opt ? `-${opt}` : ''}-${kind}.png`;

const lines = [];
const log = (...args) => {
  const line = args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' ');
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
  if (m.type() === 'error') problems.console.push(m.text().slice(0, 200));
});
page.on('pageerror', (err) => problems.console.push(`pageerror ${String(err).slice(0, 200)}`));
page.on('requestfailed', (r) => problems.failed.push(`${r.method()} ${new URL(r.url()).pathname} ${r.failure()?.errorText}`));
page.on('response', (r) => {
  const p = new URL(r.url()).pathname;
  if (p.startsWith('/api/v1') && r.status() >= 400) problems.status.push(`${r.request().method()} ${p.replace(/[0-9a-f-]{36}/g, '<id>')} ${r.status()}`);
});

const wait = (ms) => page.waitForTimeout(ms);
const pressEl = async (loc) => (isMobile ? loc.tap() : loc.click());
const tabs = () => page.getByRole('navigation', { name: '画面の切り替え' });
async function tab(name) {
  await tabs().getByRole('button', { name: new RegExp(`^${name}`) }).tap();
  await wait(250);
}

async function login(name) {
  await page.getByRole('heading', { name: 'デモユーザーを選んでログイン' }).waitFor();
  await page.getByLabel('名前・所属で絞り込む').fill(name.split(' ')[0]);
  await pressEl(page.locator('.login-card').getByRole('button', { name: new RegExp(`^${name}`) }));
  await page.locator('#graph-center-title').filter({ hasText: `中心: ${name}（あなた）` }).waitFor();
  await page.waitForFunction((n) => (document.querySelector('.graph-canvas')?.getAttribute('aria-label') ?? '').includes(n), name);
  await wait(800);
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
const guideCount = () =>
  page.evaluate(() => document.querySelector('.graph-canvas')?._cyreg?.cy?.nodes('.ring-guide').length ?? -1);
async function chooseView(name) {
  await pressEl(viewSwitch().getByText(name, { exact: true }));
  const want = name === '同心円' ? 3 : 0;
  for (let i = 0; i < 60; i += 1) {
    if ((await guideCount()) === want) break;
    await wait(50);
  }
  await wait(400);
}
const canvasSize = () =>
  page.evaluate(() => {
    const c = document.querySelector('.graph-canvas');
    return c ? `${c.clientWidth}x${c.clientHeight}` : 'なし';
  });
const detailHeading = () =>
  page.evaluate(() => document.querySelector('#detail h3')?.textContent?.trim() ?? '（見出しなし）');
async function fitAll() {
  await pressEl(page.getByRole('button', { name: '全体を表示' }));
  await wait(500);
}
async function zoomTo(level) {
  await page.evaluate((lv) => {
    const c = document.querySelector('.graph-canvas');
    const cy = c?._cyreg?.cy;
    if (cy) cy.zoom({ level: lv, renderedPosition: { x: c.clientWidth / 2, y: c.clientHeight / 2 } });
  }, level);
  await wait(500);
}
async function closeSheet() {
  if (!isMobile) return false;
  const close = page.locator('#detail .sheet__close');
  if (await close.isVisible()) {
    await close.tap();
    await wait(400);
    return true;
  }
  return false;
}
async function collapseLeft() {
  const fold = page.getByRole('button', { name: /たたむ/ });
  if (await fold.isVisible()) {
    await fold.click();
    await wait(600);
  }
}
async function searchKeyword(word) {
  if (isMobile) await tab('探す・一覧');
  const form = page.getByRole('search');
  await form.getByLabel('キーワード').fill(word);
  const res = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/search');
  await pressEl(form.getByRole('button', { name: '探す', exact: true }));
  const status = (await res).status();
  await wait(700);
  return status;
}

/** 点の位置（キャンバスの中）。数だけ返す */
const pointOf = (id) =>
  page.evaluate((target) => {
    const cy = document.querySelector('.graph-canvas')?._cyreg?.cy;
    const n = cy?.getElementById(target);
    if (!n || n.empty()) return null;
    const p = n.renderedPosition();
    return { x: Number(p.x), y: Number(p.y) };
  }, id);
/** 押す所の一番上の要素（キャンバスの外の部品なら、その部品のクラスを返す） */
const topAt = (x, y) =>
  page.evaluate(
    ([px, py]) => {
      const top = document.elementFromPoint(px, py);
      const area = document.querySelector('.graph-canvas');
      if (top !== null && area !== null && area.contains(top)) return 'canvas';
      if (!top) return '（なし）';
      const owner = top.closest('[class]');
      return `${top.tagName.toLowerCase()}.${String(owner?.className ?? '').split(' ')[0]}`;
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
  await wait(700);
  return { pressed: true, top };
}
const selectedNode = () =>
  page.evaluate(() => {
    const cy = document.querySelector('.graph-canvas')?._cyreg?.cy;
    const sel = cy?.nodes('.is-selected').toArray()[0];
    return sel ? { id: String(sel.id()), name: String(sel.data('name')) } : null;
  });
/** 図の点（中心を除く）の id と名前と段 */
const allPoints = () =>
  page.evaluate(() => {
    const cy = document.querySelector('.graph-canvas')?._cyreg?.cy;
    return cy
      .nodes()
      .toArray()
      .filter((n) => !n.hasClass('ring-guide'))
      .map((n) => ({
        id: String(n.id()),
        name: String(n.data('name')),
        center: n.data('isCenter') === true,
        tier: n.data('isCenter') === true ? '中心' : n.data('isGroup') === true ? 'グループ' : `${Number(n.data('hop'))}次`,
      }));
  });

/** 中心の名前の箱と、ほかの点の本体・名前の箱の重なり（画面の座標）。z は効いている z-index で比べる */
const probeCenter = () =>
  page.evaluate(() => {
    const c = document.querySelector('.graph-canvas');
    const cy = c?._cyreg?.cy;
    const ctr = cy.nodes().toArray().find((n) => n.data('isCenter') === true);
    const opts = { includeNodes: false, includeEdges: false, includeLabels: true, includeOverlays: false };
    const lb = ctr.renderedBoundingBox(opts);
    const cz = Number(ctr.style('z-index'));
    const front = [];
    const back = [];
    const labelHits = [];
    const selfHit = [];
    for (const n of cy.nodes().toArray()) {
      if (n === ctr || n.hasClass('ring-guide')) continue;
      const nb = n.renderedBoundingBox({ includeNodes: true, includeEdges: false, includeLabels: false, includeOverlays: false });
      const ox = Math.min(lb.x2, nb.x2) - Math.max(lb.x1, nb.x1);
      const oy = Math.min(lb.y2, nb.y2) - Math.max(lb.y1, nb.y1);
      const z = Number(n.style('z-index'));
      const isSel = n.hasClass('is-selected');
      if (ox > 2 && oy > 2) (isSel ? selfHit : z > cz ? front : back).push(`${n.data('name')}（${Math.round(ox)}x${Math.round(oy)}px z${z}）`);
      if (!n.hasClass('label-hidden') && String(n.data('label') ?? '') !== '') {
        const tb = n.renderedBoundingBox(opts);
        const tx = Math.min(lb.x2, tb.x2) - Math.max(lb.x1, tb.x1);
        const ty = Math.min(lb.y2, tb.y2) - Math.max(lb.y1, tb.y1);
        if (tb.w > 0 && tx > 0.5 && ty > 0.5) labelHits.push(`${n.data('name')}（${Math.round(tx)}x${Math.round(ty)}）`);
      }
    }
    const sel = cy.nodes('.is-selected').toArray()[0];
    const cb = c.getBoundingClientRect();
    const sheet = document.querySelector('#detail');
    const sb = sheet?.getBoundingClientRect();
    const sheetTop = sheet?.getAttribute('data-presentation') === 'sheet' && sb && sb.height > 0 && getComputedStyle(sheet).visibility !== 'hidden' ? sb.top : null;
    const labelBottom = cb.top + lb.y2;
    return {
      above: ctr.hasClass('label-above'),
      hidden: ctr.hasClass('label-hidden'),
      centerZ: cz,
      front,
      back,
      selfHit,
      labelHits,
      inCanvas: lb.x1 >= 0 && lb.y1 >= 0 && lb.x2 <= c.clientWidth && lb.y2 <= c.clientHeight,
      underSheet: sheetTop !== null && labelBottom > sheetTop,
      selected: sel ? String(sel.data('name')) : null,
      selectedLabelShown: sel ? !sel.hasClass('label-hidden') || sel.hasClass('is-selected') : null,
    };
  });

/** 段ごとの名前の数（label-hidden が無く is-selected でない点） */
const countLabels = () =>
  page.evaluate(() => {
    const cy = document.querySelector('.graph-canvas')?._cyreg?.cy;
    const r = { 中心: [0, 0], '1次': [0, 0], グループ: [0, 0], '2次': [0, 0], '3次': [0, 0] };
    const hidden1 = [];
    let pairs = 0;
    const boxes = [];
    for (const n of cy.nodes().toArray()) {
      if (n.hasClass('ring-guide')) continue;
      const tier = n.data('isCenter') === true ? '中心' : n.data('isGroup') === true ? 'グループ' : `${Number(n.data('hop'))}次`;
      if (!r[tier]) continue;
      r[tier][1] += 1;
      const shown = !n.hasClass('label-hidden') && !n.hasClass('is-selected');
      if (shown) {
        r[tier][0] += 1;
        const bb = n.renderedBoundingBox({ includeNodes: false, includeEdges: false, includeLabels: true, includeOverlays: false });
        if (bb.w > 0) boxes.push(bb);
      }
      if (tier === '1次' && n.hasClass('label-hidden')) hidden1.push(String(n.data('name')));
    }
    for (let i = 0; i < boxes.length; i += 1)
      for (let j = i + 1; j < boxes.length; j += 1) {
        const a = boxes[i];
        const b = boxes[j];
        if (Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1) > 0.5 && Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1) > 0.5) pairs += 1;
      }
    const people = [0, 0];
    for (const t of ['中心', '1次', '2次', '3次']) {
      people[0] += r[t][0];
      people[1] += r[t][1];
    }
    const fmt = (v) => `${v[0]}/${v[1]}`;
    return { 中心: fmt(r['中心']), '1次': fmt(r['1次']), グループ: fmt(r['グループ']), '2次': fmt(r['2次']), '3次': fmt(r['3次']), 人: fmt(people), hidden1, 名前の箱の重なり: pairs };
  });
const matchInfo = () =>
  page.evaluate(() => {
    const cy = document.querySelector('.graph-canvas')?._cyreg?.cy;
    const m = cy.nodes('.match').toArray();
    return { 候補: m.length, 名前の出た候補: m.filter((n) => !n.hasClass('label-hidden')).map((n) => String(n.data('name'))) };
  });

function finish() {
  log('監視', problems);
  fs.writeFileSync(`${OUT}/${mode}-${viewTag}-${size}-dpr${dpr}${opt ? `-${opt}` : ''}-${kind}.log`, lines.join('\n'));
}

await page.goto(BASE);

// ---------------------------------------------------------------- centerlabel
if (mode === 'centerlabel') {
  await login('山田 太郎');
  if (opt === 'collapsed') await collapseLeft();
  if (VIEW === 'ネットワーク') await chooseView('ネットワーク');
  log('キャンバス', await canvasSize(), '表示', VIEW);
  log('選ぶ前', await probeCenter());
  const watch = ['三浦 愛', '斎藤 悠斗', '渡辺 葵', '松本 彩', '小林 美咲', '金子 舞', 'まちの実証実験ラボ', '試合の日をもっと楽しく'];
  const stats = { 行: 0, 上: 0, 手前: 0, 隠れ: 0, 名前どうし: 0, 外: 0, シートの下: 0, 閉じた後の上: 0, 閉じた後の手前: 0 };
  const record = async (label, name, i, phase) => {
    const r = await probeCenter();
    const bad = r.front.length > 0 || r.hidden;
    log(phase, i, name, '選択', r.selected, '上', r.above, '隠れ', r.hidden, '手前', r.front, '奥', r.back, '選んだ点', r.selfHit, '名前', r.labelHits, 'キャンバス内', r.inCanvas, 'シートの下', r.underSheet);
    return { r, bad };
  };
  if (opt === 'collapsed') {
    // 左の一覧は開くとキャンバスが替わるので、点の本物の押下で選ぶ
    const pts = (await allPoints()).filter((p) => !p.center);
    for (let i = 0; i < pts.length; i += 1) {
      await page.reload();
      await page.locator('#graph-center-title').waitFor();
      await page.waitForFunction(() => !!document.querySelector('.graph-canvas')?._cyreg?.cy);
      await wait(900);
      await collapseLeft();
      if (VIEW === 'ネットワーク') await chooseView('ネットワーク');
      const pr = await pressAt(pts[i].id);
      const sel = await selectedNode();
      stats.行 += 1;
      if (!pr.pressed || sel?.id !== pts[i].id) {
        stats.外 += 1;
        log('押せない', pts[i].name, pr, '選ばれた', sel);
        if (!sel) continue;
      }
      const { r, bad } = await record('', pts[i].name, i, '押した後');
      if (r.above) stats.上 += 1;
      if (r.front.length) stats.手前 += 1;
      if (r.hidden) stats.隠れ += 1;
      if (r.labelHits.length) stats.名前どうし += 1;
      if (watch.includes(pts[i].name) || bad) await page.screenshot({ path: shot(`centerlabel-${viewTag}-${roma(pts[i].name)}`) });
    }
    log('集計', stats);
    finish();
  } else {
    if (isMobile) await tab('探す・一覧');
    const list = page.locator('details.graph-people');
    if ((await list.getAttribute('open')) === null) await pressEl(list.locator('summary'));
    const btns = list.locator('section.graph-people__group li button');
    const names = await btns.evaluateAll((bs) => bs.map((b) => (b.textContent ?? '').trim()));
    log('一覧の行の数', names.length);
    for (let i = 0; i < names.length; i += 1) {
      if (isMobile) {
        await tab('探す・一覧');
        if ((await list.getAttribute('open')) === null) await pressEl(list.locator('summary'));
      }
      await pressEl(btns.nth(i));
      await wait(800);
      if (isMobile && (await tabs().getByRole('button', { name: /^つながり/ }).getAttribute('aria-current')) !== 'page') await tab('つながり');
      const sel = await selectedNode();
      const short = sel?.name ?? names[i].slice(0, 10);
      stats.行 += 1;
      const { r, bad } = await record('', short, i, isMobile ? 'シートを開いたまま' : '選んだ後');
      if (r.above) stats.上 += 1;
      if (r.front.length) stats.手前 += 1;
      if (r.hidden) stats.隠れ += 1;
      if (r.labelHits.length) stats.名前どうし += 1;
      if (r.underSheet) stats.シートの下 += 1;
      if (watch.includes(short) || bad) await page.screenshot({ path: shot(`centerlabel-${viewTag}-${roma(short)}${isMobile ? '-sheet' : ''}`) });
      if (isMobile) {
        const closed = await closeSheet();
        if (closed) {
          const after = await record('', short, i, 'シートを閉じた後');
          if (after.r.above) stats.閉じた後の上 += 1;
          if (after.r.front.length || after.r.hidden) stats.閉じた後の手前 += 1;
          if (watch.includes(short) || after.bad) await page.screenshot({ path: shot(`centerlabel-${viewTag}-${roma(short)}-closed`) });
        }
      }
    }
    log('集計', stats);
    finish();
  }
}

// ---------------------------------------------------------------- states（スマホ。読み込み中・エラー・空）
if (mode === 'states') {
  await login('山田 太郎');
  const big = opt === '200';
  const addFont = async () => {
    if (big) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  };
  const geom = () =>
    page.evaluate(() => {
      const box = (el, name) => {
        if (!el) return null;
        const b = el.getBoundingClientRect();
        if (b.width === 0 || b.height === 0) return null;
        return { name, x1: b.left, x2: b.right, y1: b.top, y2: b.bottom };
      };
      const items = [
        box(document.querySelector('.graph-legend-toggle__summary'), '図の見方'),
        box(document.querySelector('.graph-view-switch'), '切り替え'),
        box(document.querySelector('.graph-state .status__body'), '状態の文'),
        box(document.querySelector('.graph-state .button-retry'), 'もう一度'),
        box(document.querySelector('.graph-message__empty'), '空の文'),
      ].filter(Boolean);
      const pairs = [];
      for (let i = 0; i < items.length; i += 1)
        for (let j = i + 1; j < items.length; j += 1) {
          const a = items[i];
          const b = items[j];
          if (Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1) > 0.5 && Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1) > 0.5) pairs.push(`${a.name}×${b.name}`);
        }
      const stage = document.querySelector('.graph-stage')?.getBoundingClientRect();
      const outside = items.filter((it) => stage && (it.x1 < stage.left - 0.5 || it.x2 > stage.right + 0.5 || it.y2 > stage.bottom + 0.5)).map((it) => it.name);
      const msg = document.querySelector('.graph-state .status__message')?.textContent ?? '';
      return {
        items: items.map((it) => `${it.name} ${Math.round(it.x1)},${Math.round(it.y1)}-${Math.round(it.x2)},${Math.round(it.y2)}`),
        pairs,
        outside,
        msg: msg.slice(0, 30),
        fontPx: getComputedStyle(document.documentElement).fontSize,
      };
    });
  const NET = '**/api/v1/peers/*/network*';
  for (const view of ['同心円', 'ネットワーク']) {
    const tag = view === '同心円' ? 'concentric' : 'network';
    // 読み込み中
    await page.route(NET, async (route) => {
      await new Promise((r) => setTimeout(r, 5000));
      await route.continue().catch(() => {});
    });
    await page.reload();
    await addFont();
    await page.locator('.graph-view-switch').waitFor();
    if (view === 'ネットワーク') await pressEl(viewSwitch().getByText('ネットワーク', { exact: true }));
    await wait(1200);
    log(view, '読み込み中', await geom());
    await page.screenshot({ path: shot(`states${big ? '-font200' : ''}-loading-${tag}`) });
    await page.unroute(NET);
    await wait(5000);
    // エラー
    await page.route(NET, (route) =>
      route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ code: 'SERVICE_UNAVAILABLE', message: '確認用' }) }),
    );
    await page.reload();
    await addFont();
    await page.locator('.graph-state .button-retry').waitFor();
    if (view === 'ネットワーク') await pressEl(viewSwitch().getByText('ネットワーク', { exact: true }));
    await wait(800);
    log(view, 'エラー', await geom());
    await page.screenshot({ path: shot(`states${big ? '-font200' : ''}-error-${tag}`) });
    await page.unroute(NET);
    // 空（中心だけの応答に差し替える）
    await page.route(NET, async (route) => {
      const res = await route.fetch();
      const body = await res.json();
      const center = body.nodes.find((n) => n.id === body.center);
      await route.fulfill({
        response: res,
        body: JSON.stringify({ ...body, nodes: center ? [center] : [], edges: [], groups: [], memberships: [], groupConnections: [] }),
      });
    });
    await page.reload();
    await addFont();
    await page.locator('.graph-message__empty').waitFor();
    if (view === 'ネットワーク') await chooseView('ネットワーク');
    await wait(800);
    log(view, '空', await geom(), '表示', await page.evaluate(() => document.querySelector('.graph-stage input[type="radio"]:checked')?.value ?? ''));
    await page.screenshot({ path: shot(`states${big ? '-font200' : ''}-empty-${tag}`) });
    await page.unroute(NET);
  }
  finish();
}

// ---------------------------------------------------------------- retry（スマホ・文字 200% のエラーで「もう一度読み込む」に届くか）
if (mode === 'retry') {
  await login('山田 太郎');
  const NET = '**/api/v1/peers/*/network*';
  await page.route(NET, (route) =>
    route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ code: 'SERVICE_UNAVAILABLE', message: '確認用' }) }),
  );
  await page.reload();
  if (opt === '200') await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  const btn = page.locator('.graph-state .button-retry');
  await btn.waitFor();
  await wait(800);
  const where = () =>
    btn.evaluate((b) => {
      const r = b.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      const top = document.elementFromPoint(x, y);
      const tabsEl = document.querySelector('nav[aria-label="画面の切り替え"]');
      const scrollers = [];
      for (let e = b.parentElement; e; e = e.parentElement) {
        const s = getComputedStyle(e);
        if (/(auto|scroll)/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 1) scrollers.push(`${e.tagName.toLowerCase()}.${String(e.className).split(' ')[0]} ${e.scrollTop}/${e.scrollHeight - e.clientHeight}`);
      }
      const doc = document.scrollingElement;
      return {
        button: `${Math.round(r.left)},${Math.round(r.top)}-${Math.round(r.right)},${Math.round(r.bottom)}`,
        tabsTop: tabsEl ? Math.round(tabsEl.getBoundingClientRect().top) : null,
        topIsButton: top === b || b.contains(top),
        topAt: top ? `${top.tagName.toLowerCase()}.${String(top.className).split(' ')[0]}` : null,
        scrollers,
        docScroll: `${doc.scrollTop}/${doc.scrollHeight - doc.clientHeight}`,
      };
    });
  log('最初', await where());
  await page.screenshot({ path: shot('retry-first') });
  await btn.scrollIntoViewIfNeeded();
  await wait(400);
  log('ボタンへ送った後', await where());
  await page.screenshot({ path: shot('retry-scrolled') });
  await page.unroute(NET);
  let ok = true;
  try {
    await pressEl(btn);
  } catch (err) {
    ok = false;
    log('押せない', String(err).slice(0, 200));
  }
  if (ok) {
    await page.waitForFunction(() => (document.querySelector('.graph-canvas')?._cyreg?.cy?.nodes().length ?? 0) > 3, null, { timeout: 8000 }).catch(() => {});
    log('押した後', '点の数', await page.evaluate(() => document.querySelector('.graph-canvas')?._cyreg?.cy?.nodes().length ?? 0));
  }
  finish();
}

// ---------------------------------------------------------------- names（名前の数と「防災」の後の候補の名前）
if (mode === 'names') {
  await login('山田 太郎');
  if (opt === 'collapsed') await collapseLeft();
  await chooseView('ネットワーク');
  log('キャンバス', await canvasSize());
  log('最初', await countLabels());
  await page.screenshot({ path: shot('names-first') });
  await fitAll();
  await zoomTo(2);
  log('2倍', await countLabels());
  await page.screenshot({ path: shot('names-2x') });
  await fitAll();
  // 防災で探した後（たたんでいる時は開いて探し、またたたむ）
  if (opt === 'collapsed') {
    await page.getByRole('button', { name: '探す・一覧を開く' }).click();
    await wait(600);
  }
  log('防災 探す', await searchKeyword('防災'));
  const listNames = await page.evaluate(() => [...document.querySelectorAll('.candidate-option__name')].map((e) => (e.textContent ?? '').trim()));
  log('探した結果の一覧の名前', listNames);
  if (isMobile) await tab('つながり');
  if (opt === 'collapsed') await collapseLeft();
  await wait(500);
  log('キャンバス（防災の後）', await canvasSize());
  log('防災 ネットワーク 最初', await countLabels(), await matchInfo());
  await page.screenshot({ path: shot('names-bosai-network') });
  await chooseView('同心円');
  log('防災 同心円 最初', await countLabels(), await matchInfo());
  await page.screenshot({ path: shot('names-bosai-concentric') });
  finish();
}

// ---------------------------------------------------------------- recenter（ネットワーク表示のまま中心を替えた時の時間）
if (mode === 'recenter') {
  await login('山田 太郎');
  await chooseView('ネットワーク');
  const runs = Number(opt || 3);
  // 5ms ごとに位置の署名を読み、押した時・応答が届いた時・位置が変わり始めた時・止まった時を記録する
  const arm = () =>
    page.evaluate(() => {
      const st = { t0: null, first: null, last: null, sig0: null, resEnd: null, changes: [], sizes: [] };
      window.__s6c2 = st;
      const sig = () => {
        const cy = document.querySelector('.graph-canvas')?._cyreg?.cy;
        if (!cy) return 'なし';
        let s = 0;
        let k = 0;
        for (const n of cy.nodes().toArray()) {
          if (n.hasClass('ring-guide')) continue;
          const p = n.position();
          k += 1;
          s += Math.round(p.x * 10) * (k % 7 + 1) + Math.round(p.y * 10) * (k % 5 + 3);
        }
        const ctr = cy.nodes().toArray().find((n) => n.data('isCenter') === true);
        return `${ctr ? ctr.id() : ''}:${k}:${s}`;
      };
      st.sig0 = sig();
      let prev = st.sig0;
      document.addEventListener('pointerdown', () => { if (st.t0 === null) st.t0 = performance.now(); }, { capture: true, once: true });
      document.addEventListener('click', () => { if (st.t0 === null) st.t0 = performance.now(); }, { capture: true, once: true });
      const timer = setInterval(() => {
        const s = sig();
        if (s !== prev) {
          const now = performance.now();
          if (st.first === null) st.first = now;
          st.last = now;
          prev = s;
          st.changes.push(now);
          const cv = document.querySelector('.graph-canvas');
          const cyy = cv?._cyreg?.cy;
          const ctrN = cyy?.nodes().toArray().find((n) => n.data('isCenter') === true);
          st.sizes.push((cv ? cv.clientWidth + 'x' + cv.clientHeight : '') + ' 輪' + (cyy ? cyy.nodes('.ring-guide').length : -1) + ' 中心' + (ctrN ? ctrN.data('name') + '@' + Math.round(ctrN.position().x) + ',' + Math.round(ctrN.position().y) : ''));
        }
      }, 5);
      setTimeout(() => clearInterval(timer), 6000);
      return true;
    });
  const read = () =>
    page.evaluate(() => {
      const st = window.__s6c2;
      const ents = performance.getEntriesByType('resource').filter((e) => /\/peers\/[^/]+\/network/.test(e.name) && e.startTime >= (st.t0 ?? 0) - 5);
      const res = ents.length ? ents[ents.length - 1].responseEnd : null;
      return {
        押してから止まるまで: st.last !== null && st.t0 !== null ? Number((st.last - st.t0).toFixed(1)) : null,
        応答から止まるまで: st.last !== null && res !== null ? Number((st.last - res).toFixed(1)) : null,
        応答から変わり始め: st.first !== null && res !== null ? Number((st.first - res).toFixed(1)) : null,
        通信: res !== null && st.t0 !== null ? Number((res - st.t0).toFixed(1)) : null,
        変わった時_応答から: res !== null ? st.changes.map((t) => Math.round(t - res)) : [],
        その時のキャンバス: st.sizes,
      };
    });
  const state = () =>
    page.evaluate(() => {
      const c = document.querySelector('.graph-canvas');
      const cy = c?._cyreg?.cy;
      const ctr = cy.nodes().toArray().find((n) => n.data('isCenter') === true);
      const p = ctr.renderedPosition();
      return {
        見出し: document.querySelector('#graph-center-title')?.textContent ?? '',
        中心: String(ctr.data('name')),
        中心の画面位置: `${Math.round(p.x)},${Math.round(p.y)}`,
        キャンバスの真ん中: `${Math.round(c.clientWidth / 2)},${Math.round(c.clientHeight / 2)}`,
        輪の目安: cy.nodes('.ring-guide').length,
        表示: document.querySelector('.graph-stage input[type="radio"]:checked')?.value ?? '',
      };
    });
  const pts = await allPoints();
  const target = pts.find((p) => p.name === '坂本 航');
  for (let i = 0; i < runs; i += 1) {
    // 坂本 航を選んで「この人のつながりを見る」
    await closeSheet();
    await fitAll();
    if (isMobile) {
      await tab('探す・一覧');
      const list = page.locator('details.graph-people');
      if ((await list.getAttribute('open')) === null) await pressEl(list.locator('summary'));
      await pressEl(list.getByRole('button', { name: /^坂本 航/ }).first());
      await wait(700);
      if ((await tabs().getByRole('button', { name: /^つながり/ }).getAttribute('aria-current')) !== 'page') await tab('つながり');
    } else {
      const pr = await pressAt(target.id);
      if (!pr.pressed) log('坂本 航を押せない', pr);
    }
    const btn = page.locator('#detail').getByRole('button', { name: 'この人のつながりを見る' });
    await btn.waitFor();
    await arm();
    await pressEl(btn);
    await page.locator('#graph-center-title').filter({ hasText: '坂本 航' }).waitFor();
    await wait(2000);
    log(i + 1, '坂本 航へ', await read(), await state());
    if (i === 0) await page.screenshot({ path: shot('recenter-sakamoto') });
    // 自分を中心に戻す
    await closeSheet();
    const back = page.getByRole('button', { name: '自分を中心に戻す' });
    await back.waitFor();
    await arm();
    await pressEl(back);
    await page.locator('#graph-center-title').filter({ hasText: '山田 太郎（あなた）' }).waitFor();
    await wait(2000);
    log(i + 1, '自分へ', await read(), await state());
    if (i === 0) await page.screenshot({ path: shot('recenter-back') });
  }
  finish();
}

// ---------------------------------------------------------------- taps（スマホ。詳細シートを閉じた状態で、点の真ん中をタップ）
if (mode === 'taps') {
  await login('山田 太郎');
  const pts = (await allPoints()).filter((p) => !p.center);
  let ok = 0;
  const miss = [];
  for (let i = 0; i < pts.length; i += 1) {
    await page.reload();
    await page.locator('#graph-center-title').waitFor();
    await page.waitForFunction(() => !!document.querySelector('.graph-canvas')?._cyreg?.cy);
    await wait(900);
    if (VIEW === 'ネットワーク') await chooseView('ネットワーク');
    await fitAll();
    const pr = await pressAt(pts[i].id);
    const sel = await selectedNode();
    const heading = await detailHeading();
    if (pr.pressed && sel?.id === pts[i].id) ok += 1;
    else miss.push(`${pts[i].name}（${pts[i].tier}）→ ${pr.pressed ? `選ばれた: ${sel ? sel.name : 'なし'}` : `上に: ${pr.top}`}`);
    log(i, pts[i].name, pts[i].tier, pr, '選ばれた', sel?.name ?? null, '見出し', heading);
  }
  log('集計', VIEW, `${ok}/${pts.length}`, '選べなかった', miss);
  finish();
}

// ---------------------------------------------------------------- spacing（スマホ。指の幅（44px）の中にほかの点の本体が入る点の数）
if (mode === 'spacing') {
  await login('山田 太郎');
  if (VIEW === 'ネットワーク') await chooseView('ネットワーク');
  await fitAll();
  const r = await page.evaluate(() => {
    const c = document.querySelector('.graph-canvas');
    const cy = c._cyreg.cy;
    const ns = cy.nodes().toArray().filter((n) => !n.hasClass('ring-guide'));
    const half = 22;
    let crowded = 0;
    const names = [];
    const gaps = [];
    const sizes = [];
    for (const n of ns) {
      if (n.data('isCenter') === true) continue;
      const p = n.renderedPosition();
      const own = n.renderedBoundingBox({ includeNodes: true, includeEdges: false, includeLabels: false, includeOverlays: false });
      sizes.push(own.w);
      let nearest = Infinity;
      let hit = false;
      for (const m of ns) {
        if (m === n) continue;
        const b = m.renderedBoundingBox({ includeNodes: true, includeEdges: false, includeLabels: false, includeOverlays: false });
        const q = m.renderedPosition();
        nearest = Math.min(nearest, Math.hypot(q.x - p.x, q.y - p.y));
        if (b.x1 < p.x + half && b.x2 > p.x - half && b.y1 < p.y + half && b.y2 > p.y - half) hit = true;
      }
      gaps.push(nearest);
      if (hit) {
        crowded += 1;
        names.push(String(n.data('name')));
      }
    }
    gaps.sort((a, b) => a - b);
    sizes.sort((a, b) => a - b);
    return {
      点: ns.length - 1,
      指の幅にほかの点が入る点: crowded,
      その点: names,
      いちばん近い点までの距離_中央値: Math.round(gaps[Math.floor(gaps.length / 2)]),
      いちばん近い点までの距離_最小: Math.round(gaps[0]),
      点の画面の大きさ_最小: Math.round(sizes[0]),
      点の画面の大きさ_中央値: Math.round(sizes[Math.floor(sizes.length / 2)]),
      拡大率: Number(cy.zoom().toFixed(3)),
    };
  });
  log(VIEW, r);
  await page.screenshot({ path: shot(`spacing-${viewTag}`) });
  finish();
}

// ---------------------------------------------------------------- flow（正常系の通し）
if (mode === 'flow') {
  await login('山田 太郎');
  if (!isMobile && opt === 'collapsed') await collapseLeft();
  await chooseView('ネットワーク');
  log('切り替え（ネットワーク）', await canvasSize(), '輪の目安', await guideCount());
  await page.screenshot({ path: shot('flow-network') });
  // 1次の人を図で押す（坂本 航）
  const pts = await allPoints();
  const sk = pts.find((p) => p.name === '坂本 航');
  log('坂本 航を押す', await pressAt(sk.id), '見出し', await detailHeading(), '選択', await selectedNode(), '中心の名前', await probeCenter());
  await page.screenshot({ path: shot('flow-select') });
  await closeSheet();
  await chooseView('同心円');
  log('同心円へ戻す', '輪の目安', await guideCount(), '選択', await selectedNode());
  await chooseView('ネットワーク');
  // 探す → 佐藤 花子に申請
  log('データ分析 探す', await searchKeyword('データ分析'));
  if (isMobile) await tab('つながり');
  log('黄の輪', await matchInfo());
  if (isMobile) await tab('探す・一覧');
  const row = page.getByRole('button', { name: /^佐藤 花子/ }).first();
  await pressEl(row);
  await wait(800);
  log('佐藤 花子の詳細', await detailHeading(), '表示', await page.evaluate(() => document.querySelector('.graph-stage input[type="radio"]:checked')?.value ?? ''));
  const connect = page.locator('#detail section.connect');
  await pressEl(connect.getByRole('button', { name: 'つながりを申請する' }));
  const sent = page.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/v1/connection-requests');
  await pressEl(connect.getByRole('button', { name: '申請を送る' }));
  log('申請', (await sent).status());
  await wait(800);
  await page.screenshot({ path: shot('flow-applied') });
  await closeSheet();
  await logout();
  await login('佐藤 花子');
  await chooseView('ネットワーク');
  if (isMobile) await tab('お知らせ');
  else await page.getByRole('banner').getByRole('button', { name: /^お知らせ/ }).click();
  const item = page.locator('li.notice', { hasText: '山田 太郎さんから、つながりの申請が届きました。' });
  await item.waitFor();
  const accepted = page.waitForResponse((r) => r.request().method() === 'POST' && /\/accept$/.test(new URL(r.url()).pathname));
  await pressEl(item.getByRole('button', { name: '承認する' }));
  log('承認', (await accepted).status());
  await wait(1500);
  if (isMobile) await item.getByRole('button', { name: '図で見る' }).tap();
  else await page.locator('#detail').getByRole('button', { name: '閉じる' }).click();
  await wait(1200);
  log('承認の後', '表示', await page.evaluate(() => document.querySelector('.graph-stage input[type="radio"]:checked')?.value ?? ''), '輪の目安', await guideCount(), '名前', await countLabels(), '中心の名前', await probeCenter());
  await page.screenshot({ path: shot('flow-accepted') });
  finish();
}

await browser.close();
