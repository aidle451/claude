// Sprint 5 サイクル2 動作確認（tester・この回に新しく書いた確かめ用のスクリプト）。手順書 §4 の C2-a〜C2-d。
// page.evaluate は数・文字列・真偽だけを返す（checklist §0）。図の点は本物のタップ・クリックで選ぶ。
// 使い方: docker compose run --rm --entrypoint node e2e e2e/manual/s5c2-check.mjs <mode> <幅> <高さ> <画素比> <mobile 0|1>
//   mode: hover（C2-a）・names（C2-b）・bosai（C2-c。デモの流れの後の形を作ってから測る）・empty（C2-d の 1。人を選んでおく）
import { chromium } from '@playwright/test';

const [MODE, W, H, DPR, MOB, EXTRA] = process.argv.slice(2);
const width = Number(W);
const height = Number(H);
const mobile = MOB === '1';
const IMG = '/app/docs/sprints/img';
const TAG = `${MODE}-${width}x${height}${mobile ? '-sp' : '-pc'}`;
const problems = [];

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width, height },
  deviceScaleFactor: Number(DPR),
  isMobile: mobile,
  hasTouch: mobile,
});
const page = await context.newPage();
page.on('console', (m) => {
  if (m.type() === 'error') problems.push(`console: ${m.text().slice(0, 160)}`);
});
page.on('pageerror', (e) => problems.push(`pageerror: ${String(e).slice(0, 160)}`));
page.on('requestfailed', (r) => problems.push(`requestfailed: ${r.method()} ${r.url()}`));
page.on('response', (r) => {
  if (r.url().includes('/api/v1') && r.status() >= 500) problems.push(`5xx: ${r.status()} ${r.url()}`);
});

const out = (ok, name, detail) => console.log(`${ok ? 'OK ' : 'NG '} ${name} ${detail === undefined ? '' : JSON.stringify(detail)}`);
const info = (name, detail) => console.log(`INFO ${name} ${JSON.stringify(detail)}`);
const press = (loc) => (mobile ? loc.tap() : loc.click());
const tabs = () => page.getByRole('navigation', { name: '画面の切り替え' });
const shot = (name) => page.screenshot({ path: `${IMG}/sprint-5-C2-${TAG}-${name}.png` });

async function login(name) {
  await page.getByRole('heading', { name: 'デモユーザーを選んでログイン' }).waitFor();
  await page.getByLabel('名前・所属で絞り込む').fill(name.split(' ')[0]);
  await press(page.locator('.login-card').getByRole('button', { name: new RegExp(`^${name}`) }));
  await page.locator('#graph-center-title').filter({ hasText: `中心: ${name}（あなた）` }).waitFor();
  await page.waitForTimeout(1500);
}
async function logout() {
  if (mobile) await press(tabs().getByRole('button', { name: '自分' }));
  await press(page.getByRole('button', { name: 'ログアウト' }).first());
}
/** 要素の背景と下線と :hover の有無（文字と真偽だけ） */
async function look(loc) {
  return loc.evaluate((el) => {
    const s = getComputedStyle(el);
    return { bg: s.backgroundColor, deco: s.textDecorationLine, hover: el.matches(':hover') };
  });
}
/** 何もしない所（ヘッダーの題）を押して、ホバーを外す */
async function pressNeutral() {
  const b = await page.locator('.app-header__title').boundingBox();
  if (mobile) await page.touchscreen.tap(b.x + 4, b.y + b.height / 2);
  else await page.mouse.click(b.x + 4, b.y + b.height / 2);
  await page.waitForTimeout(300);
}
async function openSearchTab() {
  if (mobile) await press(tabs().getByRole('button', { name: '探す・一覧' }));
  await page.waitForTimeout(300);
}
async function searchByInterface(name) {
  const form = page.getByRole('search');
  const filter = form.locator('details.search-filter');
  if ((await filter.getAttribute('open')) === null) await press(filter.locator('summary'));
  await form.getByRole('checkbox', { name }).check();
}
async function nodePoint(name) {
  return page.evaluate((target) => {
    const c = document.querySelector('.graph-canvas');
    const cy = c._cyreg.cy;
    const n = cy.nodes().toArray().find((x) => x.data('name') === target);
    if (!n) return null;
    const p = n.renderedPosition();
    const r = c.getBoundingClientRect();
    return { id: String(n.id()), x: r.left + p.x, y: r.top + p.y };
  }, name);
}
async function pressNode(name) {
  if (mobile) {
    const close = page.locator('#detail .sheet__close');
    if (await close.isVisible()) {
      await close.tap();
      await page.waitForTimeout(600);
    }
  }
  const p = await nodePoint(name);
  if (mobile) await page.touchscreen.tap(p.x, p.y);
  else await page.mouse.click(p.x, p.y);
  await page.waitForTimeout(1800);
  return p;
}

// ---- C2-a ホバー ----
async function checkTouch(label, loc, { after } = {}) {
  const before = await look(loc);
  await press(loc);
  const at0 = await look(loc);
  await page.waitForTimeout(400);
  const at400 = await look(loc);
  if (after) await after();
  await pressNeutral();
  const ref = await look(loc);
  // 押した直後の色が、ホバーの外れた後（ほかの所を押した後）の色と同じなら、押したまま残る灰色は無い
  const ok = at0.bg === ref.bg && at400.bg === ref.bg && at0.deco === ref.deco;
  out(ok, `C2-a タッチ ${label}`, { before: before.bg, at0: at0.bg, at400: at400.bg, ref: ref.bg, deco: [at0.deco, ref.deco], hoverAt0: at0.hover });
  return { before, at0, ref };
}
async function hoverTouch() {
  const media = await page.evaluate(() => ({
    hoverHover: matchMedia('(hover: hover)').matches,
    hoverNone: matchMedia('(hover: none)').matches,
    pointerCoarse: matchMedia('(pointer: coarse)').matches,
    anyHover: matchMedia('(any-hover: hover)').matches,
  }));
  info('C2-a matchMedia', media);
  // 下のタブ（押すと今のタブになる）
  const searchTab = tabs().getByRole('button', { name: '探す・一覧' });
  const currentBg = (await look(tabs().getByRole('button', { name: 'つながり' }))).bg;
  const t = await checkTouch('下のタブ「探す・一覧」', searchTab);
  info('C2-a 今のタブの色（押す前の「つながり」）', { currentBg, tappedTabAt0: t.at0.bg });
  await shot('a-tab-after-tap');
  // 探すボタン（状態が変わらない）
  await searchByInterface('データ分析');
  const go = page.getByRole('search').getByRole('button', { name: '探す', exact: true });
  const b = await checkTouch('「探す」ボタン', go);
  out(b.before.bg === b.at0.bg, 'C2-a タッチ 「探す」ボタン 押す前と同じ', { before: b.before.bg, at0: b.at0.bg });
  await page.locator('#search-peers-title').waitFor();
  await page.waitForTimeout(600);
  await shot('a-search-after-tap');
  // 候補の行（押すと選ばれ、つながりのタブへ替わる）
  info('候補の行', await page.locator('ul[aria-labelledby="search-peers-title"] .candidate-option').evaluateAll((els) => els.map((e) => (e.textContent || '').slice(0, 20))));
  const sato = page.locator('ul[aria-labelledby="search-peers-title"] .candidate-option').filter({ hasText: '佐藤 花子' });
  await checkTouch('探した候補の行「佐藤 花子」', sato, { after: openSearchTab });
  await shot('a-candidate-after');
  // 図の一覧の行
  await openSearchTab();
  const people = page.locator('details.graph-people');
  if ((await people.getAttribute('open')) === null) {
    await people.locator('summary').scrollIntoViewIfNeeded();
    await press(people.locator('summary'));
    await page.waitForTimeout(300);
  }
  const person = people.locator('.person-option').first();
  await person.scrollIntoViewIfNeeded();
  await checkTouch('図の一覧の行（先頭）', person, { after: openSearchTab });
  await shot('a-person-after');
  // お知らせの行（開く・閉じるだけで画面に残る）
  await press(tabs().getByRole('button', { name: /^お知らせ/ }));
  await page.locator('#detail-title').filter({ hasText: 'お知らせ' }).waitFor();
  await page.waitForTimeout(500);
  const toggles = page.locator('.notice__toggle');
  const n = await toggles.count();
  info('お知らせの行の数', { n });
  const unread = page.locator(".notice[data-unread='true'] .notice__toggle").first();
  if ((await unread.count()) > 0) await checkTouch('お知らせの行（未読）', unread);
  await shot('a-notice-unread-after');
  const read = page.locator(".notice:not([data-unread='true']) .notice__toggle").first();
  if ((await read.count()) > 0) await checkTouch('お知らせの行（既読）', read);
  await shot('a-notice-read-after');
  // 対照: 直す前と同じ形（@media で包まない :hover）の規則を足すと、同じ確かめで灰色が残ることを見る（確かめが直しを見分けられるか）
  await page.addStyleTag({ content: '.notice__toggle:hover { background: var(--color-surface-muted); }' });
  const ctl = page.locator(".notice:not([data-unread='true']) .notice__toggle").nth(1);
  const cb = await look(ctl);
  await press(ctl);
  const ca = await look(ctl);
  out(ca.bg !== cb.bg, 'C2-a 対照（包まない規則を足すと押した直後に灰色が残る＝確かめが見分けられる）', { before: cb.bg, at0: ca.bg, hover: ca.hover });
  await shot('a-control-unwrapped');
  // 実ブラウザで、:hover を含む規則がどれも、今は当たらない @media の中にあるか
  const rules = await page.evaluate(() => {
    let total = 0;
    let inactive = 0;
    const walk = (list, media) => {
      for (const r of Array.from(list)) {
        if (r.media && r.cssRules) walk(r.cssRules, r.media.mediaText);
        else if (r.selectorText && r.selectorText.includes(':hover')) {
          total += 1;
          if (media && !matchMedia(media).matches) inactive += 1;
        }
      }
    };
    for (const sh of Array.from(document.styleSheets)) {
      try {
        walk(sh.cssRules, '');
      } catch (e) {
        // 読めない表は数えない
      }
    }
    return { total, inactive };
  });
  info('C2-a :hover の規則（足した対照の1つを含む）と、今は当たらない @media の中のもの', rules);
  // 別のタブに替えてから戻った後（参考）
  await press(tabs().getByRole('button', { name: 'つながり' }));
  await page.waitForTimeout(300);
  await press(tabs().getByRole('button', { name: /^お知らせ/ }));
  await page.waitForTimeout(500);
  info('替えて戻った後のお知らせの先頭の行', await look(toggles.first()));
}
async function hoverMouse() {
  const media = await page.evaluate(() => ({ hoverHover: matchMedia('(hover: hover)').matches, hoverNone: matchMedia('(hover: none)').matches }));
  info('C2-a matchMedia', media);
  const hv = async (label, loc, expect, name) => {
    await loc.scrollIntoViewIfNeeded();
    await page.mouse.move(2, height - 2);
    await page.waitForTimeout(150);
    const before = await look(loc);
    await loc.hover();
    await page.waitForTimeout(200);
    const on = await look(loc);
    const ok = on.bg === expect.bg && (expect.deco === undefined || on.deco === expect.deco);
    out(ok, `C2-a マウス ${label}`, { before: before.bg, on: on.bg, deco: on.deco, hover: on.hover, expect });
    await shot(name);
    await page.mouse.move(2, height - 2);
  };
  const MUTED = 'rgb(243, 244, 246)';
  await hv('ヘッダー「お知らせ」', page.locator('.header-button--notice'), { bg: EXTRA_PRIMARY_HOVER }, 'a-hover-header');
  await searchByInterface('データ分析');
  await press(page.getByRole('search').getByRole('button', { name: '探す', exact: true }));
  await page.locator('#search-peers-title').waitFor();
  await page.waitForTimeout(600);
  await hv('探した候補の行', page.locator('ul[aria-labelledby="search-peers-title"] .candidate-option').first(), { bg: MUTED }, 'a-hover-candidate');
  const people = page.locator('details.graph-people');
  if ((await people.getAttribute('open')) === null) await press(people.locator('summary'));
  await hv('図の一覧の行', people.locator('.person-option').first(), { bg: MUTED }, 'a-hover-person');
  await press(page.locator('.header-button--notice'));
  await page.locator('#detail-title').filter({ hasText: 'お知らせ' }).waitFor();
  await page.waitForTimeout(500);
  const unread = page.locator(".notice[data-unread='true'] .notice__toggle").first();
  if ((await unread.count()) > 0) await hv('お知らせの行（未読）', unread, { bg: 'rgb(239, 246, 255)', deco: 'underline' }, 'a-hover-notice-unread');
  const read = page.locator(".notice:not([data-unread='true']) .notice__toggle").first();
  if ((await read.count()) > 0) await hv('お知らせの行（既読）', read, { bg: MUTED }, 'a-hover-notice-read');
}
let EXTRA_PRIMARY_HOVER = '';

// ---- C2-b 名前 ----
async function names() {
  if (mobile) {
    const nav = await tabs().ariaSnapshot();
    console.log(`TREE nav\n${nav}`);
    const p = await pressNode('鈴木 一郎');
    info('押した点', { x: Math.round(p.x), y: Math.round(p.y) });
    await page.locator('#detail').getByRole('heading', { level: 3, name: /鈴木 一郎/ }).waitFor();
    const tree = await page.locator('#detail').ariaSnapshot();
    console.log(`TREE detail\n${tree.split('\n').slice(0, 10).join('\n')}`);
    const exact = await page.getByRole('button', { name: '閉じる（詳細）', exact: true }).count();
    const visible = (await page.locator('#detail .sheet__close').innerText()).trim();
    out(exact === 1 && visible === '閉じる', 'C2-b 閉じる（詳細）の名前が完全一致で1つ・見える文字は「閉じる」', { exact, visible });
    await shot('b-sheet');
  }
  const noticeBtn = mobile ? tabs().getByRole('button', { name: /^お知らせ/ }) : page.locator('.header-button--notice');
  const label = await noticeBtn.getAttribute('aria-label');
  const snap = await noticeBtn.ariaSnapshot();
  info('お知らせのボタン', { ariaLabel: label, tree: snap });
  await shot('b-notice-name');
}

// ---- C2-c デモの後の「防災テックの会」 ----
async function measureGroup(gid) {
  return page.evaluate((id) => {
    const c = document.querySelector('.graph-canvas');
    const cy = c._cyreg.cy;
    const labelOpt = { includeNodes: false, includeEdges: false, includeLabels: true, includeMainLabels: true, includeSourceLabels: false, includeTargetLabels: false, includeOverlays: false };
    const bodyOpt = { includeNodes: true, includeEdges: false, includeLabels: false, includeOverlays: false };
    const box = (b) => ({ x1: b.x1, y1: b.y1, w: b.w, h: b.h });
    const hit = (a, b) => a.w > 0 && b.w > 0 && a.x1 < b.x1 + b.w && b.x1 < a.x1 + a.w && a.y1 < b.y1 + b.h && b.y1 < a.y1 + a.h;
    const g = cy.$id(id);
    const gl = box(g.renderedBoundingBox(labelOpt));
    const hits = [];
    let checked = 0;
    cy.nodes().toArray().forEach((nd) => {
      if (nd.id() === id || nd.data('memberCount') !== undefined) return;
      if (!(nd.data('isSelf') || nd.data('isCenter') || nd.data('hop') === 1)) return;
      checked += 1;
      if (hit(gl, box(nd.renderedBoundingBox(bodyOpt)))) hits.push(`${nd.data('name')}の円`);
      if (nd.style('display') !== 'none' && nd.style('text-opacity') !== '0' && hit(gl, box(nd.renderedBoundingBox(labelOpt)))) hits.push(`${nd.data('name')}の名前`);
    });
    const members = cy.edges().toArray().filter((e) => String(e.id()).startsWith(`m__${id}__`)).map((e) => cy.$id(String(e.id()).slice(`m__${id}__`.length)));
    const gp = g.position();
    let mx = 0;
    let my = 0;
    members.forEach((m) => {
      mx += m.position().x;
      my += m.position().y;
    });
    const k = members.length || 1;
    return {
      label: { x1: Math.round(gl.x1), y1: Math.round(gl.y1), w: Math.round(gl.w), h: Math.round(gl.h) },
      checked,
      hits: hits.join(','),
      members: members.length,
      dist: Math.round(Math.hypot(gp.x - mx / k, gp.y - my / k)),
      canvas: `${c.clientWidth}x${c.clientHeight}`,
      hop1: cy.nodes().toArray().filter((x) => x.data('hop') === 1).length,
    };
  }, gid);
}
async function bosai() {
  // デモの流れ（山田 太郎 → 佐藤 花子 に申請 → 佐藤 花子が承認）
  await openSearchTab();
  await searchByInterface('データ分析');
  await press(page.getByRole('search').getByRole('button', { name: '探す', exact: true }));
  const sato = page.locator('ul[aria-labelledby="search-peers-title"]').getByRole('button', { name: /^佐藤 花子/ });
  await press(sato);
  const connect = page.locator('#detail section.connect');
  await press(connect.getByRole('button', { name: 'つながりを申請する' }));
  await connect.getByLabel(/^メッセージ/).fill('動作確認です。');
  await press(connect.getByRole('button', { name: '申請を送る' }));
  await connect.getByRole('button', { name: '申請を取り消す' }).waitFor();
  await logout();
  await login('佐藤 花子');
  await press(mobile ? tabs().getByRole('button', { name: /^お知らせ/ }) : page.locator('.header-button--notice'));
  const item = page.locator('li.notice', { hasText: '山田 太郎さんから、つながりの申請が届きました。' });
  await press(item.getByRole('button', { name: '承認する' }));
  await item.filter({ hasText: '山田 太郎さんとつながりました。' }).waitFor();
  await logout();
  await login('山田 太郎');
  const p = await pressNode('防災テックの会');
  const title = (await page.locator('#detail h3').first().innerText().catch(() => '')).trim();
  const m = await measureGroup(p.id);
  out(title.includes('防災テックの会'), 'C2-c デモの後の「防災テックの会」', { title, ...m });
  await shot('c-bosai');
}

// ---- C2-d 空の文と図の見方 ----
async function empty() {
  const msg = page.locator('.graph-message__empty');
  await msg.waitFor();
  const rect = async () =>
    page.evaluate(() => {
      const r = (q) => {
        const e = document.querySelector(q);
        if (!e) return null;
        const b = e.getBoundingClientRect();
        return { top: Math.round(b.top), bottom: Math.round(b.bottom), left: Math.round(b.left), right: Math.round(b.right) };
      };
      const e = document.querySelector('.graph-message__empty').getBoundingClientRect();
      const top = document.elementFromPoint(e.left + e.width / 2, e.top + e.height / 2);
      return {
        empty: r('.graph-message__empty'),
        button: r('.graph-legend-toggle__summary'),
        canvas: r('.graph-canvas'),
        text: document.querySelector('.graph-message__empty').textContent,
        // 空の文の真ん中で一番上にある物が「図の見方」のカードか（開いた時はカードが上に描かれる決まり。ui-legend）
        cardOnTop: top !== null && top.closest('.graph-legend-toggle') !== null,
      };
    });
  const overlap = (a, b) => a && b && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  const inside = (a, b) => a.top >= b.top && a.bottom <= b.bottom && a.left >= b.left && a.right <= b.right;
  const closed = await rect();
  out(!overlap(closed.empty, closed.button) && inside(closed.empty, closed.canvas) && !closed.cardOnTop, 'C2-d 閉じた時: 空の文が「図の見方」のボタンの下で重ならず、キャンバスの中', closed);
  await shot('d-closed');
  await press(page.locator('.graph-legend-toggle__summary'));
  await page.waitForTimeout(400);
  const opened = await rect();
  out(opened.cardOnTop, 'C2-d 開いた時: カードが空の文の上に描かれる（ui-legend の決まり）', opened);
  await shot('d-open');
  await press(page.locator('.graph-legend-toggle__summary'));
  await page.waitForTimeout(400);
  const again = await rect();
  out(!again.cardOnTop, 'C2-d 閉じ直すと空の文が見える', { cardOnTop: again.cardOnTop });
}

try {
  await page.goto('http://web:5173');
  const who = MODE === 'empty' ? '和田 光' : MODE === 'names' && EXTRA === 'zero' ? '三浦 愛' : '山田 太郎';
  await login(who);
  if (MODE === 'hover') {
    if (mobile) await hoverTouch();
    else {
      EXTRA_PRIMARY_HOVER = await page.evaluate(() => {
        const d = document.createElement('div');
        d.style.background = 'var(--color-primary-hover)';
        document.body.appendChild(d);
        const v = getComputedStyle(d).backgroundColor;
        d.remove();
        return v;
      });
      await hoverMouse();
    }
  } else if (MODE === 'names') await names();
  else if (MODE === 'bosai') await bosai();
  else if (MODE === 'empty') await empty();
  else if (MODE === 'layout') {
    // C2-d の 2: PC 1024 左を開いた時のキャンバスと、その上下の部品の高さ（MCP のブラウザの値と比べる）
    const v = await page.evaluate(() => {
      const h = (q) => {
        const e = document.querySelector(q);
        if (!e) return null;
        const b = e.getBoundingClientRect();
        return `${Math.round(b.top)}+${Math.round(b.height * 10) / 10}`;
      };
      const c = document.querySelector('.graph-canvas');
      const legend = document.querySelector('[aria-label="図の見方"]');
      const items = legend ? Array.from(legend.querySelectorAll('li')).map((li) => Math.round(li.getBoundingClientRect().top)) : [];
      return {
        canvas: `${c.clientWidth}x${c.clientHeight}`,
        header: h('.app-header'),
        title: h('#graph-center-title'),
        legend: legend ? `${Math.round(legend.getBoundingClientRect().top)}+${Math.round(legend.getBoundingClientRect().height)}` : null,
        legendLines: new Set(items).size,
        sideOpen: document.querySelector('.side-pane__toggle') ? document.querySelector('.side-pane__toggle').getAttribute('aria-expanded') : null,
        font: getComputedStyle(document.body).fontFamily.slice(0, 60),
      };
    });
    info('C2-d PC の配置', v);
    await shot('d-layout');
  }
} catch (e) {
  out(false, '途中で失敗', String(e).slice(0, 400));
  await shot('error').catch(() => {});
}
console.log(`${problems.length === 0 ? 'OK ' : 'NG '} 毎回の確かめ ${JSON.stringify(problems)}`);
await context.close();
await browser.close();
