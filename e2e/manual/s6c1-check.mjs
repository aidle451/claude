// Sprint 6 サイクル1 の動作確認（ネットワーク表示 S2-3・T6-3）。この回に新しく書いた確かめ用（前のスクリプトは使い回さない）。
// 実行: docker compose run --rm --entrypoint node e2e e2e/manual/s6c1-check.mjs <mode> <幅> <高さ> <画素比> <mobile 1|0> [追加]
//   mode: names（S2-3-95）／dpr（S2-3-61）／timing（S2-3-63）／refetch（S2-3-64 と、ネットワークのまま探す・申請・承認）
//         cover（S2-3-97）／switch（S2-3-96・S2-3-81 の読み上げ）／sheet（S2-3-29・S2-3-91・S2-3-43）
//         errors（読み込み中・失敗中の切り替え、409・404 の後、中心の切り替え、読み込み直し、ログインし直し）
// 決まり（手順書 §0）: page.evaluate は数・文字・真偽だけを返す。合成の tap は使わない。図の点は座標の本物の押下で選ぶ。
// Cookie はブラウザの文脈の中だけにあり、書き出さない。
import { chromium, request as pwRequest } from '@playwright/test';
import fs from 'node:fs';

const [mode, w, h, dpr, mob, extra] = process.argv.slice(2);
const width = Number(w);
const height = Number(h);
const isMobile = mob === '1';
const opt = extra ?? '';
const BASE = 'http://web:5173';
const IMG = '/app/docs/sprints/img';
const OUT = '/app/.playwright-mcp/s6c1';
fs.mkdirSync(OUT, { recursive: true });
const kind = isMobile ? 'sp' : 'pc';
const size = `${width}x${height}`;
const shot = (name) => `${IMG}/sprint-6-C1-${name}-${size}-dpr${dpr}${opt ? `-${opt}` : ''}-${kind}.png`;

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

// 監視: コンソールのエラー、失敗した要求、/api/v1 の 4xx・5xx
const problems = { console: [], failed: [], status: [] };
page.on('console', (m) => {
  if (m.type() === 'error') problems.console.push(m.text().slice(0, 200));
});
page.on('pageerror', (err) => problems.console.push(`pageerror ${String(err).slice(0, 200)}`));
page.on('requestfailed', (r) => problems.failed.push(`${r.method()} ${new URL(r.url()).pathname} ${r.failure()?.errorText}`));
page.on('response', (r) => {
  const p = new URL(r.url()).pathname;
  if (p.startsWith('/api/v1') && r.status() >= 400) problems.status.push(`${r.request().method()} ${p} ${r.status()}`);
});
const apiLog = [];
page.on('response', (r) => {
  const p = new URL(r.url()).pathname;
  if (p.startsWith('/api/v1')) apiLog.push(`${r.status()} ${r.request().method()} ${p.replace(/[0-9a-f-]{36}/g, '<id>')}`);
});

const pressEl = async (loc) => (isMobile ? loc.tap() : loc.click());
const tabs = () => page.getByRole('navigation', { name: '画面の切り替え' });
async function tab(name) {
  await tabs().getByRole('button', { name: new RegExp(`^${name}`) }).tap();
  await page.waitForTimeout(200);
}
const wait = (ms) => page.waitForTimeout(ms);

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
const ringGuides = () =>
  page.evaluate(() => document.querySelector('.graph-canvas')?._cyreg?.cy?.nodes('.ring-guide').length ?? -1);
async function chooseView(name) {
  await pressEl(viewSwitch().getByText(name, { exact: true }));
  const want = name === '同心円' ? 3 : 0;
  for (let i = 0; i < 50; i += 1) {
    if ((await ringGuides()) === want) break;
    await wait(50);
  }
  await wait(400);
}
const checkedView = () =>
  page.evaluate(() => {
    const c = document.querySelector('.graph-stage input[type="radio"]:checked');
    return c ? c.closest('label')?.textContent ?? '' : 'なし';
  });

/** 点の名前の数を段ごとに数える（label-hidden が無く is-selected でない点）。数・文字だけを返す */
const countLabels = () =>
  page.evaluate(() => {
    const cy = document.querySelector('.graph-canvas')?._cyreg?.cy;
    if (!cy) return null;
    const r = { center: [0, 0], hop1: [0, 0], group: [0, 0], hop2: [0, 0], hop3: [0, 0], hidden1: [], zoom: Number(cy.zoom().toFixed(3)) };
    for (const n of cy.nodes().toArray()) {
      if (n.hasClass('ring-guide')) continue;
      const tier = n.data('isCenter') === true ? 'center' : n.data('isGroup') === true ? 'group' : `hop${Number(n.data('hop'))}`;
      if (!r[tier]) continue;
      r[tier][1] += 1;
      const shown = !n.hasClass('label-hidden') && !n.hasClass('is-selected');
      if (shown) r[tier][0] += 1;
      if (tier === 'hop1' && n.hasClass('label-hidden')) r.hidden1.push(String(n.data('name')));
    }
    const ppl = r.center[0] + r.hop1[0] + r.hop2[0] + r.hop3[0];
    const pplAll = r.center[1] + r.hop1[1] + r.hop2[1] + r.hop3[1];
    return { ...r, people: [ppl, pplAll] };
  });

/** 出ている名前の箱どうしの重なり（モデル座標）・中心の名前に重なる箱・画面での文字の大きさ */
const labelGeometry = () =>
  page.evaluate(() => {
    const cy = document.querySelector('.graph-canvas')?._cyreg?.cy;
    if (!cy) return null;
    const boxes = [];
    let fmin = Infinity;
    let fmax = -Infinity;
    for (const n of cy.nodes().toArray()) {
      if (n.hasClass('ring-guide') || n.hasClass('label-hidden')) continue;
      const text = String(n.data('label') ?? '');
      if (text === '') continue;
      const bb = n.boundingBox({ includeNodes: false, includeEdges: false, includeLabels: true, includeOverlays: false });
      if (!(bb.w > 0)) continue;
      boxes.push({ name: String(n.data('name')), center: n.data('isCenter') === true, x1: bb.x1, x2: bb.x2, y1: bb.y1, y2: bb.y2 });
      const fs = parseFloat(String(n.style('font-size'))) * cy.zoom();
      fmin = Math.min(fmin, fs);
      fmax = Math.max(fmax, fs);
    }
    const pairs = [];
    let centerHit = 0;
    for (let i = 0; i < boxes.length; i += 1)
      for (let j = i + 1; j < boxes.length; j += 1) {
        const a = boxes[i];
        const b = boxes[j];
        if (a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2) {
          pairs.push(`${a.name}×${b.name}`);
          if (a.center || b.center) centerHit += 1;
        }
      }
    return { shown: boxes.length, overlapPairs: pairs, centerHit, font: boxes.length ? [Number(fmin.toFixed(2)), Number(fmax.toFixed(2))] : null };
  });

const canvasSize = () =>
  page.evaluate(() => {
    const c = document.querySelector('.graph-canvas');
    return c ? `${c.clientWidth}x${c.clientHeight}` : 'なし';
  });

/** キャンバスの中での点の位置（名前で探す）。数だけ返す */
const pointOf = (name) =>
  page.evaluate((target) => {
    const cy = document.querySelector('.graph-canvas')?._cyreg?.cy;
    const hit = cy?.nodes().toArray().find((n) => n.data('name') === target);
    if (!hit) return null;
    const p = hit.renderedPosition();
    return { x: Number(p.x), y: Number(p.y) };
  }, name);

/** 図の点を本物の押下で選ぶ。押した所の一番上の要素がキャンバスの中か、を返す */
async function pressPoint(name) {
  const p = await pointOf(name);
  const box = await page.locator('.graph-canvas').boundingBox();
  if (!p || !box) return { ok: false, why: '点が無い' };
  const x = box.x + p.x;
  const y = box.y + p.y;
  const onCanvas = await page.evaluate(
    ([px, py]) => {
      const top = document.elementFromPoint(px, py);
      const area = document.querySelector('.graph-canvas');
      return top !== null && area !== null && area.contains(top);
    },
    [x, y],
  );
  if (!onCanvas) return { ok: false, why: '上に別の部品' };
  if (isMobile) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
  await wait(700);
  return { ok: true };
}
const detailHeading = () =>
  page.evaluate(() => document.querySelector('#detail h3')?.textContent?.trim() ?? '（見出しなし）');
const nodeClasses = (name) =>
  page.evaluate((target) => {
    const cy = document.querySelector('.graph-canvas')?._cyreg?.cy;
    const hit = cy?.nodes().toArray().find((n) => n.data('name') === target);
    return hit ? { selected: hit.hasClass('is-selected'), hidden: hit.hasClass('label-hidden') } : null;
  }, name);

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

async function searchKeyword(word) {
  if (isMobile) await tab('探す・一覧');
  const form = page.getByRole('search');
  await form.getByLabel('キーワード').fill(word);
  const res = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/search');
  await pressEl(form.getByRole('button', { name: '探す', exact: true }));
  const status = (await res).status();
  await wait(600);
  if (isMobile) await tab('つながり');
  return status;
}

async function inPeopleList(name, hop) {
  if (isMobile) await tab('探す・一覧');
  const list = page.locator('details.graph-people');
  if ((await list.getAttribute('open')) === null) await pressEl(list.locator('summary'));
  const section = list.locator('section.graph-people__group').filter({
    has: page.locator('h3.graph-people__title', { hasText: new RegExp(`^${hop}次`) }),
  });
  const btn = section.getByRole('button', { name: new RegExp(`^${name}`) });
  const visible = await btn.isVisible();
  return { visible, btn };
}

async function closeSheet() {
  if (!isMobile) return;
  const close = page.locator('#detail .sheet__close');
  if (await close.isVisible()) await close.tap();
  await wait(400);
}

function finish() {
  log('監視', problems);
  fs.writeFileSync(`${OUT}/${mode}-${size}-dpr${dpr}${opt ? `-${opt}` : ''}-${kind}.log`, lines.join('\n'));
}

await page.goto(BASE);

// ---------------------------------------------------------------- names（S2-3-95）
if (mode === 'names') {
  await login('山田 太郎');
  if (opt === 'collapsed') {
    await page.getByRole('button', { name: /たたむ/ }).click();
    await wait(600);
  }
  await chooseView('ネットワーク');
  log('キャンバス', await canvasSize(), '表示', await checkedView());
  log('シード 最初', await countLabels(), await labelGeometry());
  await page.screenshot({ path: shot('names-seed-first') });
  await fitAll();
  await zoomTo(2);
  log('シード 2倍', await countLabels(), await labelGeometry());
  await page.screenshot({ path: shot('names-seed-2x') });
  await fitAll();
  const first = await countLabels();
  // 名前の出ていない 1次の人を本物の押下で選ぶ
  for (const name of first.hidden1) {
    await closeSheet();
    await fitAll();
    const r = await pressPoint(name);
    const heading = await detailHeading();
    const cls = await nodeClasses(name);
    log('隠れた1次を押す', name, r, '見出し', heading, 'クラス', cls);
    if (r.ok) await page.screenshot({ path: shot(`names-press-${first.hidden1.indexOf(name)}`) });
    if (opt !== 'collapsed') {
      const li = await inPeopleList(name, 1);
      log('一覧の1次の段に', name, li.visible);
      if (li.visible) {
        await pressEl(li.btn);
        await wait(600);
        if (isMobile) await tab('つながり');
        log('一覧から選んだ後 見出し', await detailHeading(), 'クラス', await nodeClasses(name));
      }
      if (isMobile) await tab('つながり');
    }
  }
  // 防災で探した後
  await page.reload();
  await page.locator('#graph-center-title').waitFor();
  await wait(1200);
  if (opt === 'collapsed') {
    const fold = page.getByRole('button', { name: /たたむ/ });
    if (await fold.isVisible()) await fold.click();
    await wait(400);
    const open = page.getByRole('button', { name: /開く|ひらく/ });
    if (await open.isVisible()) {
      await open.click();
      await wait(400);
    }
  }
  log('読み込み直しの後の表示', await checkedView());
  await chooseView('ネットワーク');
  log('防災 探す', await searchKeyword('防災'));
  if (opt === 'collapsed') {
    const fold = page.getByRole('button', { name: /たたむ/ });
    if (await fold.isVisible()) await fold.click();
    await wait(600);
  }
  log('キャンバス（探した後）', await canvasSize());
  const matchCount = await page.evaluate(() => document.querySelector('.graph-canvas')?._cyreg?.cy?.nodes('.match').length ?? -1);
  log('防災 最初', await countLabels(), await labelGeometry(), '黄の輪', matchCount);
  await page.screenshot({ path: shot('names-bosai-first') });
  await fitAll();
  await zoomTo(2);
  log('防災 2倍', await countLabels(), await labelGeometry());
  await page.screenshot({ path: shot('names-bosai-2x') });
  finish();
}

// ---------------------------------------------------------------- dpr（S2-3-61）
if (mode === 'dpr') {
  await login('山田 太郎');
  await chooseView('ネットワーク');
  log('キャンバス', await canvasSize());
  log('最初', await countLabels(), await labelGeometry());
  await page.screenshot({ path: shot('dpr-first') });
  for (const lv of [0.49, 0.51, 1.5, 2, 3]) {
    await fitAll();
    await zoomTo(lv);
    log(`拡大率 ${lv}`, await countLabels(), await labelGeometry());
    await page.screenshot({ path: shot(`dpr-${lv}`) });
  }
  // 選んだ点だけが 0.5 未満で出るか（1次の点を本物の押下で選ぶ）
  await fitAll();
  const c = await countLabels();
  const pick = '坂本 航';
  const r = await pressPoint(pick);
  log('選ぶ', pick, r, await detailHeading());
  if (isMobile) await closeSheetKeepSelection();
  await zoomTo(0.49);
  log('選んだ後 0.49', await countLabels(), await labelGeometry(), await nodeClasses(pick));
  await page.screenshot({ path: shot('dpr-0.49-selected') });
  // PC はホイールでも境目をまたぐ（本物の入力で当て直しが走るか）
  if (!isMobile) {
    await fitAll();
    const box = await page.locator('.graph-canvas').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    const seq = [];
    for (let i = 0; i < 12; i += 1) {
      await page.mouse.wheel(0, 120);
      await wait(250);
      const cnt = await countLabels();
      seq.push(`${cnt.zoom}:${cnt.people[0] + cnt.group[0]}`);
    }
    log('ホイールで縮小 拡大率:出ている名前', seq.join(' '));
    const up = [];
    for (let i = 0; i < 16; i += 1) {
      await page.mouse.wheel(0, -120);
      await wait(250);
      const cnt = await countLabels();
      up.push(`${cnt.zoom}:${cnt.people[0] + cnt.group[0]}`);
    }
    log('ホイールで拡大 拡大率:出ている名前', up.join(' '));
    log('ホイールの後', await labelGeometry());
  }
  void c;
  finish();
}
async function closeSheetKeepSelection() {
  // シートを閉じると選択も外れるか確かめるだけ（外れたら記録）
  await closeSheet();
  log('シートを閉じた後の選択', await nodeClasses('坂本 航'));
}

// ---------------------------------------------------------------- timing（S2-3-63）
if (mode === 'timing') {
  await login('山田 太郎');
  const results = [];
  for (let round = 0; round < 3; round += 1) {
    if (round > 0) {
      await page.reload();
      await page.locator('#graph-center-title').waitFor();
      await wait(1500);
    }
    // 押してから輪の目安が消えるまで（描き替えまでを含む上限）
    const t0 = Date.now();
    await pressEl(viewSwitch().getByText('ネットワーク', { exact: true }));
    for (;;) {
      if ((await ringGuides()) === 0) break;
      await wait(5);
    }
    const click = Date.now() - t0;
    await wait(300);
    await chooseView('同心円');
    // 配置の関数そのもの（同じ応答で。モジュールを Vite から読み込み、1回目と続けて5回）
    const fn = await page.evaluate(async () => {
      const me = await (await fetch('/api/v1/me')).json();
      const id = me.peer?.id ?? me.id;
      const net = await (await fetch(`/api/v1/peers/${id}/network?depth=3`)).json();
      const mod = await import('/src/graph/network-layout.ts');
      const times = [];
      for (let i = 0; i < 6; i += 1) {
        const copy = JSON.parse(JSON.stringify(net));
        const a = performance.now();
        mod.networkPositions(copy);
        times.push(Number((performance.now() - a).toFixed(2)));
      }
      return { nodes: net.nodes.length, groups: net.groups?.length ?? -1, times };
    });
    results.push({ click, fn });
    log(`回 ${round + 1}`, { click, fn });
  }
  const firsts = results.map((r) => r.fn.times[0]).sort((a, b) => a - b);
  const warm = results.flatMap((r) => r.fn.times.slice(1)).sort((a, b) => a - b);
  const clicks = results.map((r) => r.click).sort((a, b) => a - b);
  log('中央値 関数1回目', firsts[1], '関数2回目以降', warm[Math.floor(warm.length / 2)], '押してから描き替えまで', clicks[1]);
  finish();
}

// ---------------------------------------------------------------- cover（S2-3-97）
if (mode === 'cover') {
  await login('山田 太郎');
  for (const view of ['同心円', 'ネットワーク']) {
    if (view === 'ネットワーク') await chooseView('ネットワーク');
    const sw = await viewSwitch().boundingBox();
    const cv = await page.locator('.graph-canvas').boundingBox();
    const hits = await page.evaluate(
      ([s, c]) => {
        const cy = document.querySelector('.graph-canvas')?._cyreg?.cy;
        const out = [];
        for (const n of cy.nodes().toArray()) {
          if (n.hasClass('ring-guide')) continue;
          const bb = n.renderedBoundingBox({ includeLabels: false, includeEdges: false, includeOverlays: false });
          const x1 = c.x + bb.x1;
          const x2 = c.x + bb.x2;
          const y1 = c.y + bb.y1;
          const y2 = c.y + bb.y2;
          if (x1 < s.x + s.width && s.x < x2 && y1 < s.y + s.height && s.y < y2) {
            const tier = n.data('isCenter') === true ? '中心' : n.data('isGroup') === true ? 'グループ' : `${n.data('hop')}次`;
            out.push(`${n.data('name')}（${tier}）`);
          }
        }
        return out;
      },
      [sw, cv],
    );
    log(view, 'キャンバス', await canvasSize(), '切り替えの箱', sw && { x: Math.round(sw.x - cv.x), y: Math.round(sw.y - cv.y), w: Math.round(sw.width), h: Math.round(sw.height) }, 'かかる点', hits.length, hits);
    await page.screenshot({ path: shot(`switch-cover-${view === '同心円' ? 'concentric' : 'network'}`) });
  }
  finish();
}

// ---------------------------------------------------------------- switch（S2-3-96・S2-3-81）
if (mode === 'switch') {
  await login('山田 太郎');
  log('読み上げ（同心円）', await viewSwitch().ariaSnapshot());
  if (isMobile) log('下のタブ', await tabs().ariaSnapshot());
  await viewSwitch().screenshot({ path: shot('switch-concentric') });
  await chooseView('ネットワーク');
  log('読み上げ（ネットワーク）', await viewSwitch().ariaSnapshot());
  if (isMobile) log('下のタブ（切り替えた後）', await tabs().ariaSnapshot());
  log('キャンバスの読み上げ名', await page.locator('.graph-canvas').getAttribute('aria-label'));
  await viewSwitch().screenshot({ path: shot('switch-network') });
  await page.addStyleTag({ content: 'html { filter: grayscale(1); }' });
  await viewSwitch().screenshot({ path: shot('switch-network-gray') });
  await chooseView('同心円');
  await viewSwitch().screenshot({ path: shot('switch-concentric-gray') });
  await page.reload();
  await page.locator('#graph-center-title').waitFor();
  await wait(1200);
  // Tab の順（キーボード）
  await page.locator('#graph-center-title').focus();
  const order = [];
  for (let i = 0; i < 6; i += 1) {
    await page.keyboard.press('Tab');
    order.push(
      await page.evaluate(() => {
        const a = document.activeElement;
        if (!a) return 'なし';
        const t = a.getAttribute('aria-label') || a.closest('label')?.textContent || a.textContent || a.tagName;
        return `${a.tagName.toLowerCase()}:${t.trim().slice(0, 20)}`;
      }),
    );
  }
  log('中心の見出しからの Tab の順', order.join(' → '));
  // 切り替えに Tab で入る
  await page.locator('#graph-center-title').focus();
  for (let i = 0; i < 8; i += 1) {
    await page.keyboard.press('Tab');
    const onRadio = await page.evaluate(() => document.activeElement?.getAttribute('type') === 'radio');
    if (onRadio) break;
  }
  const focused = () =>
    page.evaluate(() => `${document.activeElement?.closest('label')?.textContent}:${document.activeElement?.checked}`);
  log('Tab で入った所', await focused());
  await viewSwitch().screenshot({ path: shot('switch-focus-concentric') });
  await page.keyboard.press('ArrowRight');
  await wait(800);
  log('→ の後', await focused(), '輪の目安', await ringGuides(), '状態の文', await page.locator('.graph-message').textContent());
  await viewSwitch().screenshot({ path: shot('switch-focus-network') });
  await page.keyboard.press('ArrowLeft');
  await wait(800);
  log('← の後', await focused(), '輪の目安', await ringGuides());
  // 凡例（S2-3-82）
  const legendInfo = () =>
    page.evaluate(() => {
      const ul = document.querySelector('ul.graph-legend');
      const swap = document.querySelectorAll('.graph-legend__swap > *');
      const shown = [...swap].filter((s) => getComputedStyle(s).visibility !== 'hidden').map((s) => s.textContent?.trim().slice(0, 18));
      const st = document.querySelector('.graph-stage')?.getBoundingClientRect();
      const ub = ul?.getBoundingClientRect();
      return { shown, legendH: ub ? Math.round(ub.height) : null, stage: st ? `${Math.round(st.width)}x${Math.round(st.height)}` : null };
    });
  if (isMobile) {
    const det = page.locator('details.graph-legend-toggle');
    await det.locator('summary').tap();
    await wait(300);
    log('図の見方（同心円）', await legendInfo());
    await page.screenshot({ path: shot('legend-concentric') });
    await chooseView('ネットワーク');
    log('図の見方（ネットワーク）', await legendInfo());
    await page.screenshot({ path: shot('legend-network') });
    const sb = await viewSwitch().boundingBox();
    const lb = await det.locator('summary').boundingBox();
    log('切り替えと図の見方の箱', { sw: sb, legend: lb });
    await det.locator('summary').tap();
    await chooseView('同心円');
  } else {
    log('凡例（同心円）', await legendInfo());
    await chooseView('ネットワーク');
    log('凡例（ネットワーク）', await legendInfo());
    await chooseView('同心円');
  }
  // 200% の文字で、読み込み中とエラー（応答を差し替える）
  if (isMobile) {
    const overlapInfo = () =>
      page.evaluate(() => {
        const r = (sel) => {
          const e = document.querySelector(sel);
          if (!e) return null;
          const b = e.getBoundingClientRect();
          if (b.width === 0 && b.height === 0) return null;
          return { sel, x1: b.left, x2: b.right, y1: b.top, y2: b.bottom };
        };
        const items = ['.graph-legend-toggle__summary', '.graph-view-switch', '.graph-state .status-view, .graph-state [role="status"]', '.button-retry'].map(r).filter(Boolean);
        const pairs = [];
        for (let i = 0; i < items.length; i += 1)
          for (let j = i + 1; j < items.length; j += 1) {
            const a = items[i];
            const b = items[j];
            if (a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2) pairs.push(`${a.sel} × ${b.sel}`);
          }
        return { items: items.map((i) => `${i.sel} ${Math.round(i.x1)},${Math.round(i.y1)}-${Math.round(i.x2)},${Math.round(i.y2)}`), pairs };
      });
    await page.route('**/api/v1/peers/*/network*', async (route) => {
      await new Promise((r) => setTimeout(r, 6000));
      await route.continue().catch(() => {});
    });
    await page.reload();
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await wait(1500);
    log('200% 読み込み中', await overlapInfo());
    await page.screenshot({ path: shot('font200-loading') });
    await page.unroute('**/api/v1/peers/*/network*');
    await wait(6000);
    await page.route('**/api/v1/peers/*/network*', (route) =>
      route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ code: 'SERVICE_UNAVAILABLE', message: '確認用' }) }),
    );
    await page.reload();
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await wait(2500);
    log('200% エラー', await overlapInfo());
    await page.screenshot({ path: shot('font200-error') });
    await page.unroute('**/api/v1/peers/*/network*');
  }
  finish();
}

// ---------------------------------------------------------------- sheet（S2-3-29・S2-3-91・S2-3-43。スマホ）
if (mode === 'sheet') {
  await login('山田 太郎');
  const geom = () =>
    page.evaluate(() => {
      const c = document.querySelector('.graph-canvas');
      const cy = c?._cyreg?.cy;
      const cb = c.getBoundingClientRect();
      const sheet = document.querySelector('#detail');
      const sb = sheet?.getBoundingClientRect();
      const ctr = cy.nodes().toArray().find((n) => n.data('isCenter') === true);
      const sel = cy.nodes('.is-selected').toArray()[0];
      const pos = (n) => (n ? { x: Math.round(cb.left + n.renderedPosition().x), y: Math.round(cb.top + n.renderedPosition().y) } : null);
      return {
        canvasMid: { x: Math.round(cb.left + cb.width / 2), y: Math.round(cb.top + cb.height / 2) },
        center: pos(ctr),
        selected: pos(sel),
        selectedName: sel ? String(sel.data('name')) : null,
        sheetTop: sb && sb.height > 0 ? Math.round(sb.top) : null,
        presentation: sheet?.getAttribute('data-presentation') ?? null,
        zoom: Number(cy.zoom().toFixed(4)),
      };
    });
  // 3次の遠い人（下の方の点）を選んでシートを出し、そのまま切り替える
  const target = opt || '松本 彩';
  const r = await pressPoint(target);
  log('選ぶ', target, r, '見出し', await detailHeading());
  log('選んだ後（同心円）', await geom());
  await page.screenshot({ path: shot('sheet-concentric') });
  await pressEl(viewSwitch().getByText('ネットワーク', { exact: true }));
  await wait(1200);
  const current = await tabs().getByRole('button', { name: /^つながり/ }).getAttribute('aria-current');
  log('シートを開いたまま切り替え（ネットワーク）', await geom(), '見出し', await detailHeading(), '「つながり」aria-current', current, '輪の目安', await ringGuides());
  await page.screenshot({ path: shot('sheet-network') });
  await pressEl(viewSwitch().getByText('同心円', { exact: true }));
  await wait(1200);
  log('シートを開いたまま戻す（同心円）', await geom(), '見出し', await detailHeading());
  await closeSheet();
  log('シートを閉じた後', await geom());
  await chooseView('ネットワーク');
  await wait(500);
  log('閉じてから切り替え（ネットワーク）', await geom());
  await page.screenshot({ path: shot('sheet-closed-network') });
  finish();
}

// ---------------------------------------------------------------- refetch（S2-3-64・ネットワークのまま探す・申請・承認）
if (mode === 'refetch') {
  const allPos = () =>
    page.evaluate(() => {
      const c = document.querySelector('.graph-canvas');
      const cy = c?._cyreg?.cy;
      const out = {};
      for (const n of cy.nodes().toArray()) {
        if (n.hasClass('ring-guide')) continue;
        const p = n.renderedPosition();
        out[String(n.data('name'))] = [Math.round(p.x), Math.round(p.y)];
      }
      return out;
    });
  await login('山田 太郎');
  await chooseView('ネットワーク');
  // 探す（ネットワークのまま）
  if (isMobile) await tab('探す・一覧');
  const form = page.getByRole('search');
  const filter = form.locator('details.search-filter');
  if ((await filter.getAttribute('open')) === null) await pressEl(filter.locator('summary'));
  await form.getByRole('checkbox', { name: 'データ分析' }).check();
  await pressEl(form.getByRole('button', { name: '探す', exact: true }));
  await wait(1000);
  const row = page.locator('ul[aria-labelledby="search-peers-title"]').getByRole('button', { name: /^佐藤 花子/ });
  await pressEl(row);
  await wait(800);
  log('探した後の表示', await checkedView(), '輪の目安', await ringGuides(), '見出し', await detailHeading());
  const matchN = await page.evaluate(() => document.querySelector('.graph-canvas')?._cyreg?.cy?.nodes('.match').length ?? -1);
  log('黄の輪の点', matchN);
  const connect = page.locator('#detail section.connect');
  await pressEl(connect.getByRole('button', { name: 'つながりを申請する' }));
  await connect.getByLabel(/^メッセージ/).fill('動作確認です。');
  const sent = page.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/v1/connection-requests');
  await pressEl(connect.getByRole('button', { name: '申請を送る' }));
  log('申請', (await sent).status(), '表示', await checkedView(), '輪の目安', await ringGuides());
  await page.screenshot({ path: shot('apply-network') });
  await logout();
  await login('佐藤 花子');
  log('ログインし直しの表示', await checkedView(), '輪の目安', await ringGuides());
  await chooseView('ネットワーク');
  if (isMobile) await closeSheet();
  const before = await allPos();
  await page.screenshot({ path: shot('refetch-before') });
  if (isMobile) await tab('お知らせ');
  else await page.getByRole('banner').getByRole('button', { name: /^お知らせ/ }).click();
  await wait(800);
  const item = page.locator('li.notice', { hasText: '山田 太郎さんから、つながりの申請が届きました。' });
  const acc = page.waitForResponse((r) => /accept$/.test(new URL(r.url()).pathname));
  await pressEl(item.getByRole('button', { name: '承認する' }));
  log('承認', (await acc).status());
  await wait(1500);
  if (isMobile) await item.getByRole('button', { name: '図で見る' }).tap();
  else await page.locator('#detail').getByRole('button', { name: '閉じる' }).click();
  await wait(600);
  const pulses = [];
  for (let i = 0; i < 10; i += 1) {
    pulses.push(await page.evaluate(() => document.querySelector('.graph-canvas')?._cyreg?.cy?.edges('.is-pulse').length ?? -1));
    await wait(150);
  }
  log('承認の後の表示', await checkedView(), '輪の目安', await ringGuides(), '脈打つ線の数（150ms ごと）', pulses.join(','));
  await page.screenshot({ path: shot('refetch-after') });
  const after = await allPos();
  const moves = [];
  for (const [name, [x, y]] of Object.entries(before)) {
    const a = after[name];
    if (!a) continue;
    moves.push([name, Math.round(Math.hypot(a[0] - x, a[1] - y))]);
  }
  moves.sort((a, b) => b[1] - a[1]);
  const ds = moves.map((m) => m[1]);
  const mean = ds.reduce((s, v) => s + v, 0) / ds.length;
  const sorted = [...ds].sort((a, b) => a - b);
  log('承認の前後の点の動き（画面 px）', {
    count: ds.length,
    mean: Math.round(mean),
    median: sorted[Math.floor(sorted.length / 2)],
    max: sorted[sorted.length - 1],
    over50: ds.filter((v) => v > 50).length,
    over100: ds.filter((v) => v > 100).length,
    top8: moves.slice(0, 8),
    yamada: [before['山田 太郎'], after['山田 太郎']],
  });
  log('要求の記録', apiLog.slice(-15));
  finish();
}

// ---------------------------------------------------------------- errors（異常系・状態変化。PC か スマホ）
if (mode === 'errors') {
  const yamadaCtx = await pwRequest.newContext({ baseURL: BASE });
  const ids = Object.fromEntries(((await (await yamadaCtx.get('/api/v1/peers')).json()).peers).map((p) => [p.name, p.id]));
  await login('山田 太郎');
  // (1) 読み込み中に切り替え → 届いた時はネットワーク
  await page.route('**/api/v1/peers/*/network*', async (route) => {
    await new Promise((r) => setTimeout(r, 3000));
    await route.continue().catch(() => {});
  });
  await page.reload();
  await page.locator('#graph-center-title').waitFor();
  await wait(500);
  const loadingText = await page.locator('.graph-state').innerText();
  await pressEl(viewSwitch().getByText('ネットワーク', { exact: true }));
  log('読み込み中に切り替え', { 状態の文: loadingText.replace(/\s+/g, ' ').slice(0, 40), 選択: await checkedView() });
  await page.screenshot({ path: shot('err-loading-switch') });
  await wait(4000);
  log('届いた後', await checkedView(), '輪の目安', await ringGuides());
  await page.unroute('**/api/v1/peers/*/network*');
  // (2) 失敗中に切り替え → もう一度読み込む → ネットワークで描く
  await page.route('**/api/v1/peers/*/network*', (route) =>
    route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ code: 'SERVICE_UNAVAILABLE', message: '確認用' }) }),
  );
  await page.reload();
  await page.locator('#graph-center-title').waitFor();
  await wait(2500);
  log('失敗の表示', (await page.locator('.graph-state').innerText()).replace(/\s+/g, ' ').slice(0, 80));
  await pressEl(viewSwitch().getByText('ネットワーク', { exact: true }));
  await wait(300);
  log('失敗中に切り替え', await checkedView());
  await page.screenshot({ path: shot('err-error-switch') });
  await page.unroute('**/api/v1/peers/*/network*');
  await pressEl(page.getByRole('button', { name: 'もう一度読み込む' }));
  await wait(2000);
  log('もう一度読み込む の後', await checkedView(), '輪の目安', await ringGuides(), 'キャンバスの読み上げ名', (await page.locator('.graph-canvas').getAttribute('aria-label'))?.slice(0, 40));
  // (3) 中心の切り替え（ネットワークのまま）
  const hop1 = '坂本 航';
  if (isMobile) await closeSheet();
  const pr = await pressPoint(hop1);
  log('1次を押す', pr, await detailHeading());
  await pressEl(page.locator('#detail').getByRole('button', { name: 'この人のつながりを見る' }));
  await wait(2000);
  const cpos = await page.evaluate(() => {
    const c = document.querySelector('.graph-canvas');
    const cy = c?._cyreg?.cy;
    const ctr = cy.nodes().toArray().find((n) => n.data('isCenter') === true);
    return { name: String(ctr?.data('name')), model: ctr ? [ctr.position().x, ctr.position().y] : null, r: ctr ? [Math.round(ctr.renderedPosition().x), Math.round(ctr.renderedPosition().y)] : null, mid: [Math.round(c.clientWidth / 2), Math.round(c.clientHeight / 2)] };
  });
  log('中心を替えた後', await checkedView(), '輪の目安', await ringGuides(), '中心', cpos, '見出し', await page.locator('#graph-center-title').innerText());
  await page.screenshot({ path: shot('err-center-switch') });
  await pressEl(page.getByRole('button', { name: '自分を中心に戻す' }));
  await wait(2000);
  log('自分を中心に戻す の後', await checkedView(), '輪の目安', await ringGuides());
  // (4) 409: 同じ相手に別の場所（API）から先に申請しておき、画面の古い詳細から申請する
  if (isMobile) await closeSheet();
  await searchKeyword('佐藤');
  if (isMobile) await tab('探す・一覧');
  await pressEl(page.locator('ul[aria-labelledby="search-peers-title"]').getByRole('button', { name: /^佐藤 花子/ }));
  await wait(800);
  const connect = page.locator('#detail section.connect');
  await pressEl(connect.getByRole('button', { name: 'つながりを申請する' }));
  await yamadaCtx.post('/api/v1/session', { data: { peerId: ids['山田 太郎'] } });
  const pre = await yamadaCtx.post('/api/v1/connection-requests', { data: { toPeerId: ids['佐藤 花子'], message: '' } });
  log('API から先に申請', pre.status());
  const searchCount = () => apiLog.filter((l) => l.includes('/search')).length;
  const s0 = searchCount();
  const sent = page.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/v1/connection-requests');
  await pressEl(connect.getByRole('button', { name: '申請を送る' }));
  log('画面から申請', (await sent).status());
  await wait(1500);
  log('409 の後', { 表示: await checkedView(), 輪の目安: await ringGuides(), 探し直し: searchCount() - s0, 詳細: (await page.locator('#detail').innerText()).replace(/\s+/g, ' ').slice(0, 160) });
  await page.screenshot({ path: shot('err-409') });
  // (5) 404: 申請の行を DB から消してから、画面で取り消す
  const pg = (await import('pg')).default;
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  const del = await client.query(
    'DELETE FROM connection_requests WHERE from_peer_id = $1 AND to_peer_id = $2 AND status = $3',
    [ids['山田 太郎'], ids['佐藤 花子'], 'pending'],
  );
  await client.end();
  log('DB から消した行', del.rowCount);
  const s1 = searchCount();
  const cancel = page.waitForResponse((r) => /cancel$/.test(new URL(r.url()).pathname));
  await pressEl(connect.getByRole('button', { name: '申請を取り消す' }));
  log('取り消す', (await cancel).status());
  await wait(1500);
  log('404 の後', { 表示: await checkedView(), 輪の目安: await ringGuides(), 探し直し: searchCount() - s1, 詳細: (await page.locator('#detail').innerText()).replace(/\s+/g, ' ').slice(0, 160) });
  await page.screenshot({ path: shot('err-404') });
  // (6) 読み込み直しで同心円に戻る
  await page.reload();
  await page.locator('#graph-center-title').waitFor();
  await wait(1500);
  log('読み込み直しの後', await checkedView(), '輪の目安', await ringGuides());
  // (7) ログアウト → ログインし直し
  await chooseView('ネットワーク');
  await logout();
  await login('山田 太郎');
  log('ログインし直しの後', await checkedView(), '輪の目安', await ringGuides());
  log('要求の記録', apiLog.slice(-25));
  await yamadaCtx.dispose();
  finish();
}

// ---------------------------------------------------------------- pair（名前の箱が重なった2つの詳しい値と拡大の写し）
if (mode === 'pair') {
  const [nameA, nameB] = opt.split('+');
  await login('山田 太郎');
  if (process.argv[8] === 'collapsed') {
    await page.getByRole('button', { name: /たたむ/ }).click();
    await wait(600);
  }
  await chooseView('ネットワーク');
  if (process.env.ZOOM) {
    await fitAll();
    await zoomTo(Number(process.env.ZOOM));
  }
  const info = await page.evaluate(
    ([a, b]) => {
      const cy = document.querySelector('.graph-canvas')?._cyreg?.cy;
      const pick = (nm) => cy.nodes().toArray().find((n) => n.data('name') === nm);
      const desc = (n) => {
        const lb = n.renderedBoundingBox({ includeNodes: false, includeEdges: false, includeLabels: true, includeOverlays: false });
        const nb = n.renderedBoundingBox({ includeNodes: true, includeEdges: false, includeLabels: false, includeOverlays: false });
        const r = (v) => Math.round(v * 10) / 10;
        return {
          name: String(n.data('name')),
          label: String(n.data('label')),
          group: n.data('isGroup') === true,
          hop: n.data('hop') ?? null,
          match: n.hasClass('match'),
          above: n.hasClass('label-above'),
          labelBox: [r(lb.x1), r(lb.y1), r(lb.x2), r(lb.y2)],
          bodyBox: [r(nb.x1), r(nb.y1), r(nb.x2), r(nb.y2)],
        };
      };
      const A = pick(a);
      const B = pick(b);
      return A && B ? [desc(A), desc(B)] : null;
    },
    [nameA, nameB],
  );
  log('2つの点', info);
  if (info) {
    const cv = await page.locator('.graph-canvas').boundingBox();
    const xs = [...info[0].labelBox, ...info[1].labelBox];
    const x1 = Math.min(xs[0], xs[4]) - 30;
    const y1 = Math.min(xs[1], xs[5]) - 30;
    const x2 = Math.max(xs[2], xs[6]) + 30;
    const y2 = Math.max(xs[3], xs[7]) + 30;
    await page.screenshot({ path: shot('pair'), clip: { x: cv.x + x1, y: cv.y + y1, width: x2 - x1, height: y2 - y1 } });
  }
  finish();
}

// ---------------------------------------------------------------- centerlabel（選んだ時に中心の名前がほかの点の本体に隠れないか。一覧から1人ずつ選ぶ）
if (mode === 'centerlabel') {
  await login('山田 太郎');
  const view = process.env.VIEW || 'ネットワーク';
  if (view === 'ネットワーク') await chooseView('ネットワーク');
  const probe = () =>
    page.evaluate(() => {
      const cy = document.querySelector('.graph-canvas')?._cyreg?.cy;
      const ctr = cy.nodes().toArray().find((n) => n.data('isCenter') === true);
      const lb = ctr.renderedBoundingBox({ includeNodes: false, includeEdges: false, includeLabels: true, includeOverlays: false });
      const hits = [];
      for (const n of cy.nodes().toArray()) {
        if (n === ctr || n.hasClass('ring-guide')) continue;
        const nb = n.renderedBoundingBox({ includeNodes: true, includeEdges: false, includeLabels: false, includeOverlays: false });
        const ox = Math.min(lb.x2, nb.x2) - Math.max(lb.x1, nb.x1);
        const oy = Math.min(lb.y2, nb.y2) - Math.max(lb.y1, nb.y1);
        if (ox > 2 && oy > 2) hits.push(`${n.data('name')}（${Math.round(ox)}x${Math.round(oy)}px、z ${n.data('z')} 対 中心 ${ctr.data('z')}）`);
      }
      const sel = cy.nodes('.is-selected').toArray()[0];
      return { above: ctr.hasClass('label-above'), hidden: ctr.hasClass('label-hidden'), hits, selected: sel ? String(sel.data('name')) : null };
    });
  log('選ぶ前', await probe());
  if (isMobile) await tab('探す・一覧');
  const list = page.locator('details.graph-people');
  if ((await list.getAttribute('open')) === null) await pressEl(list.locator('summary'));
  const names = await list.locator('section.graph-people__group li button').evaluateAll((bs) => bs.map((b) => b.textContent?.trim() ?? ''));
  log('一覧の行の数', names.length);
  let bad = 0;
  for (let i = 0; i < names.length; i += 1) {
    if (isMobile) await tab('探す・一覧');
    const btns = list.locator('section.graph-people__group li button');
    await pressEl(btns.nth(i));
    await wait(700);
    if (isMobile && !(await tabs().getByRole('button', { name: /^つながり/ }).getAttribute('aria-current'))) await tab('つながり');
    const r = await probe();
    if (r.hits.length > 0 || r.hidden) {
      bad += 1;
      log('隠れる', r);
      if (bad <= 3) await page.screenshot({ path: shot(`centerlabel-${bad}`) });
    }
  }
  log('中心の名前に本体がかかった選択の数', bad, '/', names.length);
  finish();
}

// ---------------------------------------------------------------- focus（S2-3-96 のフォーカスの枠。箱の外側も入るように余白を付けて写す）
if (mode === 'focus') {
  await login('山田 太郎');
  const clipShot = async (name) => {
    const b = await viewSwitch().boundingBox();
    await page.screenshot({ path: shot(name), clip: { x: b.x - 12, y: b.y - 12, width: b.width + 24, height: b.height + 24 } });
  };
  await page.locator('#graph-center-title').focus();
  for (let i = 0; i < 8; i += 1) {
    await page.keyboard.press('Tab');
    if (await page.evaluate(() => document.activeElement?.getAttribute('type') === 'radio')) break;
  }
  const outline = () =>
    page.evaluate(() => {
      const l = document.activeElement?.closest('label');
      if (!l) return null;
      const s = getComputedStyle(l);
      return { label: l.textContent, outline: `${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor} offset ${s.outlineOffset}`, boxShadow: s.boxShadow.slice(0, 80) };
    });
  log('フォーカス（同心円が選ばれている）', await outline());
  await clipShot('focus-margin-concentric');
  await page.keyboard.press('ArrowRight');
  await wait(800);
  log('フォーカス（ネットワークが選ばれている）', await outline());
  await clipShot('focus-margin-network');
  finish();
}

await browser.close();
