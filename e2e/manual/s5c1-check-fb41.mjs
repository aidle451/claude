// Sprint 5 サイクル1 動作確認（tester・この回に新しく書いた確かめ用のスクリプト その3）。FB4-1-30。
// 図のグループを本物の押下で選び、選んだグループの名前の箱と、自分・1次の点の箱・名前の箱の重なりの数を読む。
// page.evaluate は数・文字列だけを返す（checklist §0）。
// 使い方: docker compose run --rm --entrypoint node e2e e2e/manual/s5c1-check-fb41.mjs <幅> <高さ> <画素比> <携帯 1|0> [search]
import { chromium } from '@playwright/test';

const [W, H, DPR, MOB, MODE] = process.argv.slice(2);
const width = Number(W);
const height = Number(H);
const mobile = MOB === '1';
const IMG = '/app/docs/sprints/img';
const TAG = `fb41-${width}x${height}-d${DPR}${MODE === 'search' ? '-search' : ''}`;
const problems = [];
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: Number(DPR), isMobile: mobile, hasTouch: mobile });
const page = await context.newPage();
page.on('console', (m) => {
  if (m.type() === 'error' && !m.text().includes('status of 401')) problems.push(`console: ${m.text().slice(0, 200)}`);
});
page.on('pageerror', (e) => problems.push(`pageerror: ${String(e).slice(0, 200)}`));
page.on('requestfailed', (r) => problems.push(`requestfailed: ${r.url()}`));
page.on('response', (r) => {
  if (r.url().includes('/api/v1') && r.status() >= 500) problems.push(`5xx: ${r.status()} ${r.url()}`);
});
const press = (loc) => (mobile ? loc.tap() : loc.click());

async function groupsNow() {
  return page.evaluate(() => {
    const c = document.querySelector('.graph-canvas');
    const cy = c._cyreg.cy;
    const r = c.getBoundingClientRect();
    return cy
      .nodes()
      .toArray()
      .filter((n) => n.data('memberCount') !== undefined)
      .map((n) => {
        const p = n.renderedPosition();
        return { id: String(n.id()), name: String(n.data('name')), x: r.left + p.x, y: r.top + p.y, inX: p.x >= 0 && p.x <= c.clientWidth ? 1 : 0, inY: p.y >= 0 && p.y <= c.clientHeight ? 1 : 0 };
      });
  });
}

async function measure(groupId) {
  return page.evaluate((gid) => {
    const c = document.querySelector('.graph-canvas');
    const cy = c._cyreg.cy;
    const labelOpt = { includeNodes: false, includeEdges: false, includeLabels: true, includeMainLabels: true, includeSourceLabels: false, includeTargetLabels: false, includeOverlays: false };
    const bodyOpt = { includeNodes: true, includeEdges: false, includeLabels: false, includeOverlays: false };
    const toBox = (b) => ({ x1: b.x1, y1: b.y1, w: b.w, h: b.h });
    const g = cy.$id(gid);
    const gl = toBox(g.renderedBoundingBox(labelOpt));
    const hit = (a, b) => a.w > 0 && b.w > 0 && a.x1 < b.x1 + b.w && b.x1 < a.x1 + a.w && a.y1 < b.y1 + b.h && b.y1 < a.y1 + a.h;
    const hits = [];
    let checked = 0;
    cy.nodes().toArray().forEach((n) => {
      if (n.id() === gid) return;
      const isPerson = n.data('memberCount') === undefined;
      if (!isPerson) return;
      if (!(n.data('isSelf') || n.data('isCenter') || n.data('hop') === 1)) return;
      checked += 1;
      const body = toBox(n.renderedBoundingBox(bodyOpt));
      const lab = toBox(n.renderedBoundingBox(labelOpt));
      if (hit(gl, body)) hits.push(`${n.data('name')}の円`);
      if (n.style('label') && n.style('text-opacity') !== '0' && n.style('display') !== 'none' && hit(gl, lab)) hits.push(`${n.data('name')}の名前`);
    });
    // 所属の点線の長さ（グラフの座標）: グループの点と、メンバーの位置の平均の距離
    const members = cy.edges().toArray().filter((e) => String(e.id()).startsWith(`m__${gid}__`)).map((e) => cy.$id(String(e.id()).slice(`m__${gid}__`.length)));
    const gp = g.position();
    let mx = 0;
    let my = 0;
    members.forEach((m) => {
      mx += m.position().x;
      my += m.position().y;
    });
    const n = members.length || 1;
    const dist = Math.round(Math.hypot(gp.x - mx / n, gp.y - my / n));
    return { label: { x1: Math.round(gl.x1), y1: Math.round(gl.y1), w: Math.round(gl.w), h: Math.round(gl.h) }, checked, hits, members: members.length, dist, zoom: Math.round(cy.zoom() * 1000) / 1000, canvas: `${c.clientWidth}x${c.clientHeight}` };
  }, groupId);
}

await page.goto('http://web:5173');
await page.getByLabel('名前・所属で絞り込む').fill('山田');
await press(page.locator('.login-card').getByRole('button', { name: /^山田 太郎/ }));
await page.locator('#graph-center-title').filter({ hasText: '中心: 山田 太郎（あなた）' }).waitFor();
await page.waitForTimeout(2000);
if (MODE === 'search') {
  if (mobile) await press(page.getByRole('navigation', { name: '画面の切り替え' }).getByRole('button', { name: /^探す/ }));
  await press(page.getByRole('search').getByRole('button', { name: '探す', exact: true }));
  await page.locator('#search-peers-title').waitFor();
  await page.waitForTimeout(800);
  if (mobile) await press(page.getByRole('navigation', { name: '画面の切り替え' }).getByRole('button', { name: 'つながり' }));
  await page.waitForTimeout(1500);
}
const sidebar = await page.evaluate(() => {
  const s = document.querySelector('.side-pane, #side-panel');
  return s ? Math.round(s.getBoundingClientRect().width) : 0;
});
console.log(`INFO ${TAG} side width=${sidebar}`);
const groups = await groupsNow();
for (const g0 of groups) {
  if (mobile) {
    const close = page.locator('#detail .sheet__close');
    if (await close.isVisible()) {
      await close.tap();
      await page.waitForTimeout(600);
    }
  }
  const g = (await groupsNow()).find((x) => x.id === g0.id);
  const onCanvas = await page.evaluate(([x, y]) => {
    const t = document.elementFromPoint(x, y);
    return t !== null && document.querySelector('.graph-canvas').contains(t) ? 1 : 0;
  }, [g.x, g.y]);
  if (!g.inX || !g.inY || !onCanvas) {
    console.log(`NG ${g.name}: 押せない（キャンバスの外か、上に別の部品）${JSON.stringify(g)}`);
    continue;
  }
  if (mobile) await page.touchscreen.tap(g.x, g.y);
  else await page.mouse.click(g.x, g.y);
  await page.waitForTimeout(2000);
  const title = (await page.locator('#detail h3').first().innerText().catch(() => '')).trim();
  const mm = await measure(g.id);
  const ok = title.includes(g.name) && mm.hits.length === 0;
  console.log(`${ok ? 'OK ' : 'NG '} ${g.name} 詳細=${title} ${JSON.stringify(mm)}`);
  await page.screenshot({ path: `${IMG}/sprint-5-C1-${TAG}-${g.name.slice(0, 6)}.png` });
}
console.log(`${problems.length === 0 ? 'OK ' : 'NG '} 毎回の確かめ ${JSON.stringify(problems)}`);
await context.close();
await browser.close();
