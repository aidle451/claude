// Sprint 5 サイクル1 動作確認（tester・この回に新しく書いた確かめ用のスクリプト その2）。
// 下半分の点のずらし・図の見方と状態の文・320px と横向き・読み上げの木。page.evaluate は数・文字列だけを返す（checklist §0）。
// 使い方: docker compose run --rm --entrypoint node e2e e2e/manual/s5c1-check-sp2.mjs <場面> <幅> <高さ> <画素比> <携帯 1|0>
import { chromium } from '@playwright/test';

const [SCENE, W, H, DPR, MOB] = process.argv.slice(2);
const width = Number(W);
const height = Number(H);
const mobile = MOB === '1';
const IMG = '/app/docs/sprints/img';
const BASE = 'http://web:5173';
const TAG = `${SCENE}-${width}x${height}`;
const results = [];
const problems = [];
function rec(name, ok, detail) {
  results.push({ name, ok });
  console.log(`${ok ? 'OK ' : 'NG '} ${name} ${detail === undefined ? '' : JSON.stringify(detail)}`);
}
const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width, height },
  deviceScaleFactor: Number(DPR),
  isMobile: mobile,
  hasTouch: mobile,
});
const page = await context.newPage();
page.on('console', (m) => {
  if (m.type() === 'error' && !m.text().includes('status of 401') && !(SCENE === 'state' && m.text().includes('status of 503'))) problems.push(`console: ${m.text().slice(0, 200)}`);
  if (m.type() === 'error' && m.text().includes('status of 503') === false && m.text().includes('status of 401')) console.log('INFO console 401');
});
page.on('pageerror', (e) => problems.push(`pageerror: ${String(e).slice(0, 200)}`));
page.on('requestfailed', (r) => problems.push(`requestfailed: ${r.method()} ${r.url()} ${r.failure()?.errorText}`));
page.on('response', (r) => {
  const u = new URL(r.url());
  if (u.pathname.startsWith('/api/v1') && r.status() >= 400) {
    const allowed = r.status() === 401 && u.pathname === '/api/v1/me';
    if (r.status() >= 500 && !r.headers()['x-s5c1-injected']) problems.push(`5xx: ${r.status()} ${u.pathname}`);
    console.log(`INFO ${allowed ? '許す' : ''}${r.status()} ${r.request().method()} ${u.pathname}`);
  }
});
const press = (loc) => (mobile ? loc.tap() : loc.click());
const tabs = () => page.getByRole('navigation', { name: '画面の切り替え' });
async function tab(name) {
  await press(tabs().getByRole('button', { name: new RegExp(`^${name}`) }));
  await page.waitForTimeout(400);
}
async function shot(name) {
  await page.screenshot({ path: `${IMG}/sprint-5-C1-${TAG}-${name}.png` });
}
async function login(name) {
  await page.getByRole('heading', { name: 'デモユーザーを選んでログイン' }).waitFor();
  await page.getByLabel('名前・所属で絞り込む').fill(name.split(' ')[0]);
  await press(page.locator('.login-card').getByRole('button', { name: new RegExp(`^${name}`) }));
  await page.locator('#graph-center-title').filter({ hasText: `中心: ${name}（あなた）` }).waitFor();
  await page.waitForTimeout(1500);
}
/** 全部の点の画面での位置（名前・x・y の数と文字だけ） */
async function allPoints() {
  return page.evaluate(() => {
    const c = document.querySelector('.graph-canvas');
    const cy = c && c._cyreg && c._cyreg.cy;
    if (!cy) return [];
    const r = c.getBoundingClientRect();
    return cy.nodes().toArray().map((n) => {
      const p = n.renderedPosition();
      return { name: String(n.data('name')), x: Math.round(r.left + p.x), y: Math.round(r.top + p.y), sel: n.hasClass('is-selected') ? 1 : 0, group: n.data('kind') === 'group' || n.isNode() && String(n.id()).startsWith('g') ? 1 : 0 };
    });
  });
}
async function box(sel) {
  return page.evaluate((s) => {
    const e = document.querySelector(s);
    if (!e) return null;
    const b = e.getBoundingClientRect();
    return { top: Math.round(b.top), bottom: Math.round(b.bottom), left: Math.round(b.left), right: Math.round(b.right) };
  }, sel);
}
async function scrollInfo() {
  return page.evaluate(() => ({ st: document.scrollingElement.scrollTop, sw: document.scrollingElement.scrollWidth, iw: window.innerWidth }));
}

try {
  await page.goto(BASE);
  if (SCENE.startsWith('reveal')) {
    if (SCENE === 'reveal-slow') {
      await page.route('**/api/v1/peers/*', async (route) => {
        if (route.request().method() === 'GET' && !route.request().url().includes('/network')) await new Promise((r) => setTimeout(r, 2000));
        await route.continue();
      });
    }
    await login('山田 太郎');
    const canvas = await box('.graph-canvas');
    const pts = await allPoints();
    // 中心より下で、キャンバスの中にあり、図の見方と重ならない人の点を下から選ぶ
    const legend = await box('.graph-legend-toggle__summary');
    const cands = pts
      .filter((p) => p.y > canvas.top + (canvas.bottom - canvas.top) * 0.45 && p.y < canvas.bottom - 10 && p.x > 10 && p.x < width - 10)
      .filter((p) => !(legend && p.y < legend.bottom && p.x < legend.right))
      .sort((a, b) => b.y - a.y);
    console.log('INFO canvas', JSON.stringify(canvas), 'points', pts.length, 'ys', JSON.stringify(pts.map((p) => p.y).sort((a, b) => b - a).slice(0, 8)), 'cands', cands.length);
    for (const target of cands.slice(0, 3)) {
      // シートが開いていれば閉じる
      const close = page.locator('#detail .sheet__close');
      if (await close.isVisible()) {
        await close.tap();
        await page.waitForTimeout(500);
      }
      const now = (await allPoints()).find((p) => p.name === target.name);
      const onCanvas = await page.evaluate(([x, y]) => {
        const t = document.elementFromPoint(x, y);
        const c = document.querySelector('.graph-canvas');
        return t !== null && c.contains(t) ? 1 : 0;
      }, [now.x, now.y]);
      if (!onCanvas) {
        rec(`下の点 ${target.name} は押せない（上に別の部品）`, true, now);
        continue;
      }
      await page.touchscreen.tap(now.x, now.y);
      await page.waitForTimeout(400);
      const atOpen = await box('#detail');
      await page.waitForTimeout(2500);
      const title = (await page.locator('#detail h3').first().innerText().catch(() => '')).trim();
      const sheet = await box('#detail');
      const after = await allPoints();
      const me = after.find((p) => p.name === target.name);
      const center = after.find((p) => p.name.startsWith('山田 太郎'));
      const ok = title.includes(target.name.split('（')[0]) && me.y < sheet.top && me.y > canvas.top;
      rec(`下の点 ${target.name} を押す → 詳細が届いて伸びたシートの上に選んだ点が見える`, ok, { tapped: now, title, sheetTopAtOpen: atOpen?.top, sheetTop: sheet.top, selected: me, center, centerVisible: center ? center.y < sheet.top && center.y > canvas.top : null });
      await shot(`reveal-${cands.indexOf(target)}`);
    }
  }

  if (SCENE === 'state') {
    // 図の状態の文（エラー・読み込み中）と「図の見方」の重なり
    await page.route('**/api/v1/peers/*/network*', async (route) => {
      await new Promise((r) => setTimeout(r, 2500));
      await route.fulfill({ status: 503, contentType: 'application/json', headers: { 'x-s5c1-injected': '1' }, body: JSON.stringify({ code: 'DB_UNAVAILABLE', message: 'テストで返した 503' }) });
    });
    await page.getByRole('heading', { name: 'デモユーザーを選んでログイン' }).waitFor();
    await page.getByLabel('名前・所属で絞り込む').fill('山田');
    await press(page.locator('.login-card').getByRole('button', { name: /^山田 太郎/ }));
    await page.waitForTimeout(1000);
    const measure = async () =>
      page.evaluate(() => {
        const s = document.querySelector('.graph-state');
        const l = document.querySelector('.graph-legend-toggle');
        const sum = document.querySelector('.graph-legend-toggle__summary');
        const first = s ? s.querySelector('p, [role="status"], [role="alert"], button, *') : null;
        const sb = s ? s.getBoundingClientRect() : null;
        const fb = first ? first.getBoundingClientRect() : null;
        const lb = sum ? sum.getBoundingClientRect() : null;
        const text = s ? s.innerText.replace(/\s+/g, ' ').trim().slice(0, 80) : '';
        // 文字のある最初の子の上端と、図の見方のボタンの下端
        let textTop = null;
        if (s) {
          const walker = document.createTreeWalker(s, NodeFilter.SHOW_TEXT);
          let n;
          while ((n = walker.nextNode())) {
            if (n.textContent.trim()) {
              const range = document.createRange();
              range.selectNodeContents(n);
              const rects = range.getClientRects();
              if (rects.length) {
                textTop = { top: Math.round(rects[0].top), left: Math.round(rects[0].left), right: Math.round(rects[0].right) };
                break;
              }
            }
          }
        }
        const legendShown = l ? getComputedStyle(l).display !== 'none' : false;
        return { text, stateTop: sb ? Math.round(sb.top) : null, firstTop: fb ? Math.round(fb.top) : null, textTop, legend: lb && legendShown ? { top: Math.round(lb.top), bottom: Math.round(lb.bottom), left: Math.round(lb.left), right: Math.round(lb.right) } : null };
      });
    const loading = await measure();
    const ovl = (mm) => (mm.legend && mm.textTop ? (mm.textTop.top < mm.legend.bottom && mm.textTop.left < mm.legend.right ? 1 : 0) : 0);
    rec('読み込み中の状態の文が「図の見方」に隠れない', ovl(loading) === 0, loading);
    await shot('state-loading');
    await page.getByText('もう一度読み込む').first().waitFor({ timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(500);
    const err = await measure();
    rec('エラーの状態の文が「図の見方」に隠れない', ovl(err) === 0 && err.text.length > 0, err);
    await shot('state-error');
    if (err.legend) {
      await press(page.locator('.graph-legend-toggle__summary'));
      await page.waitForTimeout(400);
      const cardOver = await page.evaluate(() => {
        const card = document.querySelector('.graph-legend-toggle .graph-legend');
        const b = card.getBoundingClientRect();
        const t = document.elementFromPoint(b.left + 20, b.top + 10);
        return { onTop: card.contains(t) ? 1 : 0 };
      });
      rec('「図の見方」を開くとカードが状態の文の上に出る', cardOver.onTop === 1, cardOver);
      await shot('state-error-legend-open');
    }
    const s = await scrollInfo();
    rec('横スクロール無し・scrollTop 0', s.sw <= s.iw && s.st === 0, s);
  }

  if (SCENE === 'tabs320') {
    await login('山田 太郎');
    const info = await page.evaluate(() =>
      Array.from(document.querySelectorAll('.bottom-tabs__tab')).map((t) => {
        const lab = t.querySelector('.bottom-tabs__label');
        const cs = getComputedStyle(lab);
        const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.5;
        return { text: lab.textContent, sw: t.scrollWidth, cw: t.clientWidth, lsw: lab.scrollWidth, lcw: lab.clientWidth, lines: Math.round(lab.getBoundingClientRect().height / lh), fontSize: cs.fontSize };
      }),
    );
    const ok = info.length === 4 && info.every((i) => i.sw <= i.cw && i.lines === 1 && i.lsw <= i.lcw);
    rec('S4-1-32(2) 320 で下のタブの文字が1行に入る', ok, info);
    const s = await scrollInfo();
    rec('320 横スクロール無し', s.sw <= s.iw, s);
    await shot('tabs');
    await tab('探す・一覧');
    await shot('search');
    const s2 = await scrollInfo();
    rec('320 探す・一覧 横スクロール無し', s2.sw <= s2.iw && s2.st === 0, s2);
    await tab('自分');
    await shot('me');
  }

  if (SCENE === 'landscape') {
    await login('山田 太郎');
    let s = await scrollInfo();
    rec('横向き (1) 横スクロール無し', s.sw <= s.iw && s.st === 0, s);
    await shot('graph');
    await tab('探す・一覧');
    const form = page.getByRole('search');
    const filter = form.locator('details.search-filter');
    if ((await filter.getAttribute('open')) === null) await press(filter.locator('summary'));
    await form.getByRole('checkbox', { name: 'データ分析' }).check();
    const btn = form.getByRole('button', { name: '探す', exact: true });
    await btn.scrollIntoViewIfNeeded();
    await press(btn);
    const row = page.locator('ul[aria-labelledby="search-peers-title"]').getByRole('button', { name: /^佐藤 花子/ });
    await row.waitFor();
    await row.scrollIntoViewIfNeeded();
    await shot('search');
    const panelScroll = await page.evaluate(() => {
      const p = document.querySelector('#side-panel, .side-pane');
      return p ? { sh: p.scrollHeight, ch: p.clientHeight, st: p.scrollTop } : null;
    });
    s = await scrollInfo();
    rec('横向き (2) 探す・一覧はパネルの中で送れる・ページは送らない', s.st === 0 && s.sw <= s.iw, { panelScroll, s });
    await press(row);
    await page.locator('#detail').getByRole('heading', { level: 3, name: /佐藤 花子/ }).waitFor();
    await page.waitForTimeout(1500);
    const sizeBtns = await page.locator('#detail').getByRole('button', { name: /^(広げる|縮める)$/ }).count();
    const d = await box('#detail');
    rec('横向き (3) シートは高さが1つ・広げる縮めるが出ない', sizeBtns === 0, { sizeBtns, detail: d, sheet: await page.locator('#detail').getAttribute('data-sheet') });
    await shot('sheet');
    const connect = page.locator('#detail section.connect');
    const req = connect.getByRole('button', { name: 'つながりを申請する' });
    await req.scrollIntoViewIfNeeded();
    await press(req);
    const msg = connect.getByLabel(/^メッセージ/);
    await msg.fill('横向きの確かめです。');
    const send = connect.getByRole('button', { name: '申請を送る' });
    await send.scrollIntoViewIfNeeded();
    const sendBox = await send.boundingBox();
    await press(send);
    await connect.getByRole('button', { name: '申請を取り消す' }).waitFor();
    s = await scrollInfo();
    rec('横向き (4) 申請を送れる（ボタンに届く）・申請を取り消すが出る', s.st === 0, { sendBox, s });
    await shot('requested');
  }

  if (SCENE === 'aria') {
    await login('山田 太郎');
    const snap1 = await page.locator('body').ariaSnapshot();
    console.log('ARIA1-BEGIN');
    console.log(snap1);
    console.log('ARIA1-END');
    await press(page.locator('#detail .sheet__close').first()).catch(() => {});
    // 図の点（佐藤 花子でなく1次の人）を本物のタップで選ぶ
    const pts = await allPoints();
    const canvas = await box('.graph-canvas');
    const legend = await box('.graph-legend-toggle__summary');
    const target = pts.find((p) => p.name === '鈴木 一郎') || pts.find((p) => p.y > canvas.top + 60 && p.y < canvas.bottom - 20 && !(legend && p.y < legend.bottom + 10 && p.x < legend.right));
    await page.touchscreen.tap(target.x, target.y);
    await page.waitForTimeout(2500);
    const snap2 = await page.locator('complementary').first().ariaSnapshot().catch(async () => page.locator('#detail').ariaSnapshot());
    console.log(`ARIA2-BEGIN tapped=${target.name}`);
    console.log(snap2.split('\n').slice(0, 25).join('\n'));
    console.log('ARIA2-END');
    await shot('sheet');
  }
} catch (e) {
  rec('スクリプトの途中で失敗', false, String(e).slice(0, 500));
  await shot('zz-error').catch(() => {});
}
rec('毎回の確かめ（コンソールのエラー・失敗した要求・5xx。ログイン前の /me の 401 と、わざと返した 503 は除く）', problems.length === 0, problems);
await context.close();
await browser.close();
console.log(`SUMMARY ok=${results.filter((r) => r.ok).length} ng=${results.filter((r) => !r.ok).length}`);
