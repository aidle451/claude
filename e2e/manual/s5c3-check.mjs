// Sprint 5 サイクル3 の動作確認（デモの通し D-1〜D-3）。この回に新しく書いた確かめ用（前のスクリプトは使い回さない）。
// 実行: docker compose run --rm --entrypoint node e2e e2e/manual/s5c3-check.mjs <mode> <幅> <高さ> <画素比> <mobile 1|0> [名札]
//   mode: flow（D-1・D-2 の通し）／bosai（D-3。4つのグループを本物の押下で選び、名前の箱の重なりを数える）
// 決まり（手順書 §0）: page.evaluate は数・文字・真偽だけを返す。合成の tap は使わない。図の点は座標の本物の押下で選ぶ。
// Cookie はブラウザの文脈の中だけにあり、書き出さない。
import { chromium } from '@playwright/test';

const [mode, w, h, dpr, mob, tagArg] = process.argv.slice(2);
const width = Number(w);
const height = Number(h);
const isMobile = mob === '1';
const tag = tagArg ?? '';
const BASE = 'http://web:5173';
const IMG = '/app/docs/sprints/img';
const size = `${width}x${height}`;
const kind = isMobile ? 'sp' : 'pc';
const shotName = (step) => `${IMG}/sprint-5-C3-${mode}-${size}${dpr === '1' && isMobile ? '-dpr1' : ''}-${kind}${tag ? `-${tag}` : ''}-${step}.png`;

const out = [];
const log = (...args) => {
  const line = args.join(' ');
  out.push(line);
  console.log(line);
};

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width, height },
  deviceScaleFactor: Number(dpr),
  isMobile,
  hasTouch: isMobile,
  locale: 'ja-JP',
  ...(mode === 'flow' && isMobile ? { recordVideo: { dir: '/app/.playwright-mcp/s5c3-video', size: { width, height } } } : {}),
});
const page = await context.newPage();

// 監視: コンソールのエラー、失敗した要求、/api/v1 の 4xx・5xx
const problems = { console: [], failed: [], status: [] };
page.on('console', (m) => {
  if (m.type() === 'error') problems.console.push(m.text().slice(0, 200));
});
page.on('requestfailed', (r) => problems.failed.push(`${r.method()} ${new URL(r.url()).pathname} ${r.failure()?.errorText}`));
page.on('response', (r) => {
  const p = new URL(r.url()).pathname;
  if (p.startsWith('/api/v1') && r.status() >= 400) problems.status.push(`${r.request().method()} ${p} ${r.status()}`);
});

const press = async (loc) => (isMobile ? loc.tap() : loc.click());
const tabs = () => page.getByRole('navigation', { name: '画面の切り替え' });
const tabBtn = (name) => tabs().getByRole('button', { name: new RegExp(`^${name}`) });
async function tab(name) {
  await tabBtn(name).tap();
  await page.waitForTimeout(150);
}
const scrollTop = () => page.evaluate(() => document.scrollingElement.scrollTop);
const hScroll = () => page.evaluate(() => document.scrollingElement.scrollWidth - window.innerWidth);
const canvasSize = () =>
  page.evaluate(() => {
    const c = document.querySelector('.graph-canvas');
    return c ? `${c.clientWidth}x${c.clientHeight}` : 'なし';
  });

async function login(name) {
  await page.getByRole('heading', { name: 'デモユーザーを選んでログイン' }).waitFor();
  await page.getByLabel('名前・所属で絞り込む').fill(name.split(' ')[0]);
  await press(page.locator('.login-card').getByRole('button', { name: new RegExp(`^${name}`) }));
  await page.locator('#graph-center-title').filter({ hasText: `中心: ${name}（あなた）` }).waitFor();
  await page.waitForFunction((n) => (document.querySelector('.graph-canvas')?.getAttribute('aria-label') ?? '').includes(n), name);
  await page.waitForTimeout(800);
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

// 点の位置（キャンバスの中の座標。数だけ）
const pointOf = (name) =>
  page.evaluate((target) => {
    const cy = document.querySelector('.graph-canvas')?._cyreg?.cy;
    if (!cy) return null;
    const hit = cy.nodes().toArray().find((n) => n.data('name') === target);
    if (!hit) return null;
    const p = hit.renderedPosition();
    return { x: Number(p.x), y: Number(p.y) };
  }, name);

async function pressPoint(name) {
  let last = null;
  let p = null;
  for (let i = 0; i < 40; i += 1) {
    p = await pointOf(name);
    if (p && last && Math.abs(p.x - last.x) < 0.5 && Math.abs(p.y - last.y) < 0.5) break;
    last = p;
    await page.waitForTimeout(150);
  }
  if (!p) throw new Error(`点が無い: ${name}`);
  const box = await page.locator('.graph-canvas').boundingBox();
  const x = box.x + p.x;
  const y = box.y + p.y;
  const onCanvas = await page.evaluate(([px, py]) => {
    const top = document.elementFromPoint(px, py);
    const area = document.querySelector('.graph-canvas');
    if (top !== null && area !== null && area.contains(top)) return 'ok';
    return `${top?.tagName ?? 'なし'}.${String(top?.className ?? '')}`;
  }, [x, y]);
  if (onCanvas !== 'ok') throw new Error(`点の上に別の部品: ${name}（${onCanvas}、点 ${Math.round(x)},${Math.round(y)}）`);
  if (isMobile) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
}

async function closeSheet() {
  if (!isMobile) return;
  const close = page.locator('#detail .sheet__close');
  if (await close.isVisible()) await close.tap();
  await page.waitForTimeout(150);
}

const sheetState = () =>
  page.evaluate(() => {
    const d = document.querySelector('#detail');
    if (!d) return 'なし';
    const r = d.getBoundingClientRect();
    const m = document.querySelector('.main-layout')?.getBoundingClientRect();
    return `presentation=${d.getAttribute('data-presentation')} sheet=${d.getAttribute('data-sheet')} hidden=${d.hidden} top=${Math.round(r.top)} bottom=${Math.round(r.bottom)} mainBottom=${m ? Math.round(m.bottom) : '-'}`;
  });

// 注目の線の脈打ちの回数（is-pulse が 0 から 1 以上に変わった回数）を ms の間数える。数だけを返す
const countPulses = (ms) =>
  page.evaluate(
    (dur) =>
      new Promise((resolve) => {
        const cy = document.querySelector('.graph-canvas')?._cyreg?.cy;
        if (!cy) return resolve(-1);
        let on = false;
        let n = 0;
        const t0 = performance.now();
        const tick = () => {
          const now = cy.edges('.is-pulse').length > 0;
          if (now && !on) n += 1;
          on = now;
          if (performance.now() - t0 < dur) requestAnimationFrame(tick);
          else resolve(n);
        };
        tick();
      }),
    ms,
  );

async function shot(step) {
  await page.screenshot({ path: shotName(step) });
  log(`  写し: ${shotName(step).replace('/app/', '')}`);
}

async function flow() {
  await page.goto(BASE);
  await login('山田 太郎');
  log(`(1) ログイン 山田 太郎。キャンバス ${await canvasSize()}、scrollTop ${await scrollTop()}、横はみ出し ${await hScroll()}`);
  if (isMobile) {
    const cur = await tabBtn('つながり').getAttribute('aria-current');
    const bannerBtns = await page.getByRole('banner').getByRole('button').count();
    log(`  つながりのタブ aria-current=${cur}、ヘッダーのボタン数 ${bannerBtns}`);
  }
  await shot('d1-graph');
  if (isMobile) {
    // D-1: 下のタブを切り替える
    for (const name of ['探す・一覧', 'お知らせ', '自分']) {
      await tab(name);
      const cur = await tabBtn(name).getAttribute('aria-current');
      const focus = await page.evaluate(() => document.activeElement?.id || document.activeElement?.tagName);
      log(`  タブ「${name}」 aria-current=${cur} フォーカス=${focus} scrollTop=${await scrollTop()}`);
      await shot(`d1-tab-${name === '探す・一覧' ? 'search' : name === 'お知らせ' ? 'notice' : 'me'}`);
    }
    await tab('つながり');
    // D-1: 図のグループを本物のタップで選ぶ → 詳細シート
    await pressPoint('防災テックの会');
    await page.locator('#detail').getByRole('heading', { level: 3, name: /防災テックの会/ }).waitFor();
    await page.waitForTimeout(400);
    const err = await page.locator('#detail').getByText('APIに接続できません').count();
    log(`  D-1 図の「防災テックの会」をタップ → ${await sheetState()}、APIに接続できません=${err}`);
    await shot('d1-group-sheet');
    const grow = page.locator('#detail .sheet__size');
    if (await grow.isVisible()) {
      const label = await grow.textContent();
      await grow.tap();
      await page.waitForTimeout(200);
      log(`  「${label}」→ ${await sheetState()}、ボタンの文言=${await grow.textContent()}`);
      await shot('d1-group-sheet-wide');
      await grow.tap();
    } else log('  「広げる」は出ていない（中身が低いシートに収まる）');
    await closeSheet();
    log(`  閉じた後 ${await sheetState()} 選択中の行=${(await page.locator('.graph-selection').textContent())?.trim().slice(0, 40)}`);
    // D-1: 人の点を選ぶ（1次の人）
    const firstName = await page.evaluate(() => {
      const cy = document.querySelector('.graph-canvas')?._cyreg?.cy;
      const n = cy?.nodes().toArray().find((x) => x.data('hop') === 1);
      return n ? String(n.data('name')) : null;
    });
    if (firstName) {
      await pressPoint(firstName);
      await page.locator('#detail').getByRole('heading', { level: 3, name: new RegExp(firstName) }).waitFor();
      await page.waitForTimeout(300);
      log(`  D-1 図の1次の「${firstName}」をタップ → ${await sheetState()}`);
      await shot('d1-person-sheet');
      await closeSheet();
    }
  }

  // D-2 (2) 探す
  if (isMobile) await tab('探す・一覧');
  const form = page.getByRole('search');
  const filter = form.locator('details.search-filter');
  if ((await filter.getAttribute('open')) === null) await press(filter.locator('summary'));
  await form.getByRole('checkbox', { name: 'データ分析' }).check();
  const searched = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/search');
  await press(form.getByRole('button', { name: '探す', exact: true }));
  log(`(2) 探す「データ分析」→ ${(await searched).status()}`);
  const list = page.locator('ul[aria-labelledby="search-peers-title"]');
  const sato = list.getByRole('button', { name: /^佐藤 花子/ });
  await sato.waitFor();
  log(`  候補の佐藤 花子: ${(await sato.textContent()).replace(/\s+/g, ' ').slice(0, 60)}`);
  await shot('d2-search');
  // (3) 選ぶ
  await press(sato);
  await page.locator('#detail').getByRole('heading', { level: 3, name: /佐藤 花子/ }).waitFor();
  await page.waitForTimeout(500);
  if (isMobile) log(`(3) 候補を選ぶ → タブ つながり aria-current=${await tabBtn('つながり').getAttribute('aria-current')}、${await sheetState()}`);
  else log('(3) 候補を選ぶ → 右の詳細に佐藤 花子');
  const satoVisible = await page.evaluate(() => {
    const cy = document.querySelector('.graph-canvas')?._cyreg?.cy;
    const n = cy?.nodes().toArray().find((x) => x.data('name') === '佐藤 花子');
    if (!n) return 'なし';
    const p = n.renderedPosition();
    const c = document.querySelector('.graph-canvas').getBoundingClientRect();
    const d = document.querySelector('#detail').getBoundingClientRect();
    const y = c.top + p.y;
    return `点の y=${Math.round(y)} シートの上端=${Math.round(d.top)} 隠れていない=${y < d.top || document.querySelector('#detail').hidden}`;
  });
  log(`  図の佐藤 花子 ${satoVisible}`);
  await shot('d2-select');
  // (4) 申請
  const connect = page.locator('#detail section.connect');
  await press(connect.getByRole('button', { name: 'つながりを申請する' }));
  await connect.getByLabel(/^メッセージ/).fill('会の前日の通しです。よろしくお願いします。');
  const sent = page.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/v1/connection-requests');
  await press(connect.getByRole('button', { name: '申請を送る' }));
  log(`(4) 申請 → ${(await sent).status()}`);
  await connect.getByRole('button', { name: '申請を取り消す' }).waitFor();
  await shot('d2-requested');
  // (5) ログアウト → 佐藤 花子
  await logout();
  await login('佐藤 花子');
  const noticeName = isMobile
    ? await tabBtn('お知らせ').getAttribute('aria-label') ?? await tabBtn('お知らせ').textContent()
    : await page.getByRole('banner').getByRole('button', { name: /^お知らせ/ }).getAttribute('aria-label');
  log(`(5) 佐藤 花子でログイン。お知らせの名前: ${noticeName}`);
  // (6) お知らせから承認
  if (isMobile) await tab('お知らせ');
  else await page.getByRole('banner').getByRole('button', { name: /^お知らせ/ }).click();
  const item = page.locator('li.notice', { hasText: '山田 太郎さんから、つながりの申請が届きました。' });
  await item.waitFor();
  await shot('d2-notice');
  const accepted = page.waitForResponse((r) => /\/accept$/.test(new URL(r.url()).pathname));
  await press(item.getByRole('button', { name: '承認する' }));
  log(`(6) 承認 → ${(await accepted).status()}`);
  await item.getByText('山田 太郎さんとつながりました。').waitFor();
  await page.waitForTimeout(600);
  if (isMobile) {
    log(`  承認の後のタブ: お知らせ aria-current=${await tabBtn('お知らせ').getAttribute('aria-current')}（自動では移らない）`);
    await shot('d2-accepted');
    // (7) 図で見る → 脈打ち
    const pulses = countPulses(4500);
    await item.getByRole('button', { name: '図で見る' }).tap();
    const n = await pulses;
    log(`(7)「図で見る」→ つながり aria-current=${await tabBtn('つながり').getAttribute('aria-current')}、脈打ち ${n} 回、scrollTop ${await scrollTop()}、${await sheetState()}`);
    await shot('d2-graph-after');
  } else {
    await page.waitForTimeout(3500);
    await page.locator('#detail').getByRole('button', { name: '閉じる' }).click();
    await shot('d2-graph-after');
  }
  const edge = await page.evaluate(() => {
    const cy = document.querySelector('.graph-canvas')?._cyreg?.cy;
    const y = cy?.nodes().toArray().find((x) => x.data('name') === '山田 太郎');
    return y ? Number(y.data('hop')) : -1;
  });
  log(`  佐藤 花子の図の山田 太郎のホップ: ${edge}`);
  // (8) 山田 太郎に戻り、1次で出る
  await logout();
  await login('山田 太郎');
  const hop = await page.evaluate(() => {
    const cy = document.querySelector('.graph-canvas')?._cyreg?.cy;
    const y = cy?.nodes().toArray().find((x) => x.data('name') === '佐藤 花子');
    return y ? Number(y.data('hop')) : -1;
  });
  log(`(8) 山田 太郎の図の佐藤 花子のホップ: ${hop}`);
  await shot('d2-yamada-after');
}

async function measureGroups(label, prepare) {
  const groups = await page.evaluate(() => {
    const cy = document.querySelector('.graph-canvas')?._cyreg?.cy;
    return cy ? cy.nodes().toArray().filter((n) => n.data('isGroup')).map((n) => String(n.data('name'))) : [];
  });
  for (const g of groups) {
    // 選んだ時の位置のずらし（閉じても戻さない。S4-1-26）で次の点が外に出ないよう、グループごとに読み直して同じ状態から選ぶ
    await prepare();
    await pressPoint(g);
    await page.locator('#detail').getByRole('heading', { level: 3, name: new RegExp(g) }).waitFor();
    await page.waitForTimeout(600);
    const r = await page.evaluate((target) => {
      const cy = document.querySelector('.graph-canvas')._cyreg.cy;
      const labelOpts = { includeNodes: false, includeEdges: false, includeLabels: true, includeMainLabels: true, includeSourceLabels: false, includeTargetLabels: false, includeOverlays: false };
      const bodyOpts = { includeNodes: true, includeEdges: false, includeLabels: false, includeOverlays: false };
      const nodes = cy.nodes().toArray();
      const grp = nodes.find((n) => n.data('name') === target);
      const lb = grp.renderedBoundingBox(labelOpts);
      const hit = (a, b) => a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2;
      const hits = [];
      let compared = 0;
      for (const n of nodes) {
        if (n.data('isGroup') || n.data('hop') === undefined) continue;
        if (!(n.data('isSelf') || n.data('isCenter') || n.data('hop') <= 1)) continue;
        compared += 1;
        if (hit(lb, n.renderedBoundingBox(bodyOpts))) hits.push(`${n.data('name')}の円`);
        const shown = String(n.style('label') ?? '') !== '' && n.style('text-opacity') !== '0';
        const nl = n.renderedBoundingBox(labelOpts);
        if (shown && nl.w > 0.5 && nl.h > 0.5 && hit(lb, nl)) hits.push(`${n.data('name')}の名前`);
      }
      // 目標 = 所属の線・接続の線でつながったピアの位置（グラフの座標）の平均
      const peers = grp.connectedEdges().toArray().filter((e) => e.data('isMembership') || e.data('isGroupConnection')).map((e) => (e.source().id() === grp.id() ? e.target() : e.source()));
      let tx = 0;
      let ty = 0;
      for (const p of peers) {
        tx += p.position('x');
        ty += p.position('y');
      }
      const dist = peers.length ? Math.hypot(grp.position('x') - tx / peers.length, grp.position('y') - ty / peers.length) : -1;
      return { box: `${Math.round(lb.x1)},${Math.round(lb.y1)},${Math.round(lb.w)},${Math.round(lb.h)}`, hits: hits.join('・') || '0', compared, dist: Math.round(dist), members: peers.length };
    }, g);
    log(`  ${label} ${g}: 名前の箱 ${r.box}、重なり ${r.hits}（比べた点 ${r.compared}）、目標からの距離 ${r.dist}（線のピア ${r.members}）`);
    if (g === '防災テックの会') await shot(label === '初期' ? 'bosai-init' : 'bosai-search');
  }
}

async function freshView(withSearch) {
  await page.reload();
  await page.waitForFunction(() => (document.querySelector('.graph-canvas')?.getAttribute('aria-label') ?? '').includes('山田 太郎'));
  if (!isMobile) {
    const toggle = page.locator('.side-pane__toggle');
    if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click();
  }
  await page.waitForTimeout(800);
  if (withSearch) {
    if (isMobile) await tab('探す・一覧');
    const searched = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/search');
    await press(page.getByRole('search').getByRole('button', { name: '探す', exact: true }));
    const st = (await searched).status();
    if (st !== 200) log(`  条件なしで探す → ${st}`);
    if (isMobile) await tab('つながり');
    await page.waitForTimeout(800);
  }
}

async function bosai() {
  await page.goto(BASE);
  await login('山田 太郎');
  await freshView(false);
  log(`キャンバス ${await canvasSize()}（${isMobile ? 'スマホ' : '左を開いた PC'}）`);
  await measureGroups('初期', () => freshView(false));
  log('条件なしで探した後（グループごとに読み直して探してから選ぶ）');
  await measureGroups('探した後', () => freshView(true));
}

try {
  if (mode === 'flow') await flow();
  else if (mode === 'bosai') await bosai();
  else throw new Error(`mode が違います: ${mode}`);
} catch (e) {
  log(`失敗: ${String(e).slice(0, 300)}`);
  await page.screenshot({ path: shotName('error') }).catch(() => {});
  process.exitCode = 1;
} finally {
  log(`監視: コンソールのエラー ${problems.console.length} 件 ${problems.console.join(' | ')}`);
  log(`監視: 失敗した要求 ${problems.failed.length} 件 ${problems.failed.join(' | ')}`);
  log(`監視: /api/v1 の 4xx・5xx ${problems.status.length} 件 ${problems.status.join(' | ')}`);
  await context.close();
  await browser.close();
}
