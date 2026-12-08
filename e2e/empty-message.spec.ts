// つながりが無い人の図の空の文と中心の点の重なりの E2E（Sprint 7 T7-5。案1。sprint-7.md 範囲の線引き 6）。
// 受入条件 T7-5-01（対象の文・画面）・T7-5-02（箱が重ならない・全文が見える・中心の点と名前が見えている所に入る）・T7-5-03（図の見方・切り替えと
// 重ならない。スマホの帯の中の文は場所を取らない）・T7-5-04（中心の点はキャンバスの真ん中）・T7-5-06・T7-5-07（スマホはまとめの代わりに空の文、PC は今のまま）。
// 画面仕様: mobile.md §17（§17.4 寸法・§17.8 確かめ方）、graph.md §3 の空の行・§6。
// 中心だけの図は応答の差し替えで作る（page.route で network の応答から中心の人だけを残す）。ほかの人が中心の文は、シードでいちばん長い名前
// 「橋本 さくら」を探して中心にする（シードではその人につながりがあるので、応答を中心だけに差し替える。T7-5-01）。
// 文字 200% は Sprint 6 C2 と同じく `html { font-size: 200% }` を当てる。必須は スマホ 375×812 の 100%・200%、PC 1280×800（左を開く・たたむ）・
// 1024×768（左を開く）の 100%。記録（落とさず、値を出力に残す）は スマホ 320×568 と PC の 200%。測った箱は「T7-5 箱」の行で出力に残す（§17.4 の表を直す元）
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { type Layout, YAMADA, candidate, login, press, showSearch, tab } from './support/app';
import { watch } from './support/monitor';
import { reseed } from './support/seed';

const HASHIMOTO = '橋本 さくら';
const SELF_TEXT = 'あなたには、まだつながりがありません';
const OTHER_TEXT = `${HASHIMOTO}さんには、まだつながりがありません`;

type Box = { x: number; y: number; width: number; height: number };
type ViewName = '同心円' | 'ネットワーク';
type Font = 100 | 200;

/** 中心だけの図にする人の名前（応答の center の人の name で見る） */
const emptyFor = new Set<string>();

/** network の応答のうち、emptyFor の人が中心のものを、中心の人だけ（線・グループなし）に差し替える */
async function routeEmpty(page: Page): Promise<void> {
  await page.route(/\/api\/v1\/peers\/[^/]+\/network/, async (route) => {
    const res = await route.fetch();
    type Body = {
      center: string;
      nodes: { id: string; name: string; degree: number }[];
      edges: unknown[];
      groups: unknown[];
      memberships: unknown[];
      groupConnections: unknown[];
      groupGroupConnections: unknown[];
    };
    const body = (await res.json()) as Body;
    const center = body.nodes.find((n) => n.id === body.center);
    if (res.status() !== 200 || !center || !emptyFor.has(center.name)) {
      await route.fulfill({ response: res });
      return;
    }
    await route.fulfill({
      response: res,
      json: {
        ...body,
        nodes: [{ ...center, degree: 0 }],
        edges: [],
        groups: [],
        memberships: [],
        groupConnections: [],
        groupGroupConnections: [],
      },
    });
  });
}

/** 文字の大きさを当てる（200% は html の font-size。100% は外す） */
async function setFont(page: Page, font: Font): Promise<void> {
  await page.evaluate((f) => {
    const id = 't7-5-font';
    document.getElementById(id)?.remove();
    if (f === 200) {
      const style = document.createElement('style');
      style.id = id;
      style.textContent = 'html { font-size: 200% }';
      document.head.appendChild(style);
    }
  }, font);
}

/** 中心の点の円（画面の座標）と中心の名前の箱（画面の座標）。数だけを返す（support/graph.ts の決まり 1） */
async function centerShapes(page: Page): Promise<{ cx: number; cy: number; r: number; label: Box | null } | null> {
  return page.evaluate(() => {
    type BB = { x1: number; y1: number; w: number; h: number };
    type NodeLike = {
      data: (f: string) => unknown;
      renderedPosition: () => { x: number; y: number };
      renderedWidth: () => number;
      renderedBoundingBox: (o: Record<string, boolean>) => BB;
      hasClass: (c: string) => boolean;
    };
    type CyLike = { nodes: () => { toArray: () => NodeLike[] } };
    const canvas = document.querySelector('.graph-canvas') as (Element & { _cyreg?: { cy?: CyLike } }) | null;
    const node = canvas?._cyreg?.cy
      ?.nodes()
      .toArray()
      .find((n) => n.data('isCenter') === true);
    if (!canvas || !node) return null;
    const rect = canvas.getBoundingClientRect();
    const p = node.renderedPosition();
    const hidden = node.hasClass('label-hidden');
    const bb = node.renderedBoundingBox({ includeNodes: false, includeEdges: false, includeLabels: true });
    return {
      cx: rect.left + Number(p.x),
      cy: rect.top + Number(p.y),
      r: Number(node.renderedWidth()) / 2,
      label: hidden || !(bb.w > 0) ? null : { x: rect.left + bb.x1, y: rect.top + bb.y1, width: bb.w, height: bb.h },
    };
  });
}

function overlapRect(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

/** 円と箱が重なるか（箱の中で円の中心にいちばん近い点までの距離が半径より小さい） */
function overlapCircle(c: { cx: number; cy: number; r: number }, b: Box): boolean {
  const nx = Math.max(b.x, Math.min(c.cx, b.x + b.width));
  const ny = Math.max(b.y, Math.min(c.cy, b.y + b.height));
  return Math.hypot(c.cx - nx, c.cy - ny) < c.r;
}

const round = (b: Box | null) =>
  b === null
    ? null
    : `${Math.round(b.y)}〜${Math.round(b.y + b.height)}（x ${Math.round(b.x)}〜${Math.round(b.x + b.width)}）`;

/** 表示が落ち着くまで待つ（中心の点の位置と、見える文の箱が続けて2回同じ） */
async function settle(page: Page, textSelector: string): Promise<void> {
  let previous = '';
  await expect
    .poll(
      async () => {
        const now = JSON.stringify([await centerShapes(page), await page.locator(textSelector).boundingBox()]);
        const ok = now === previous && !now.includes('null,null');
        previous = now;
        return ok;
      },
      { message: '中心の点と空の文の位置が落ち着く', intervals: [150, 150, 250, 400] },
    )
    .toBe(true);
}

type Shot = {
  where: string;
  mobile: boolean;
  required: boolean;
  wanted: string;
};

/**
 * 今の画面で、空の文の箱と中心の点・名前・図の見方・切り替え・下のタブを測り、必須なら確かめる（記録は出力だけ）。
 * 見える空の文はスマホは .graph-summary__empty、PC は .graph-message__empty（T7-5-02）
 */
async function measure(page: Page, s: Shot): Promise<void> {
  const textSelector = s.mobile ? '.graph-summary__empty' : '.graph-message .graph-message__empty';
  const shown = page.locator(textSelector);
  await expect(shown).toHaveText(s.wanted);
  await settle(page, textSelector);
  const viewport = page.viewportSize()!;
  const text = (await shown.boundingBox())!;
  const canvas = (await page.locator('.graph-canvas').boundingBox())!;
  const center = (await centerShapes(page))!;
  const sw = await page.locator('.graph-stage').getByRole('radiogroup', { name: '図の表示' }).boundingBox();
  const legend = s.mobile ? await page.locator('.graph-legend-toggle__summary').boundingBox() : null;
  const tabs = s.mobile ? await page.getByRole('navigation', { name: '画面の切り替え' }).boundingBox() : null;
  const tabsTop = tabs?.y ?? viewport.height;
  const circleBox: Box = {
    x: center.cx - center.r,
    y: center.cy - center.r,
    width: 2 * center.r,
    height: 2 * center.r,
  };
  const problems: string[] = [];
  const check = (ok: boolean, what: string) => {
    if (!ok) problems.push(what);
  };
  // T7-5-02: 文の箱と中心の円・中心の名前の箱が重ならない。文の全文が見える
  check(!overlapCircle(center, text), '空の文が中心の点の円に重なる');
  check(center.label === null || !overlapRect(text, center.label), '空の文が中心の名前の箱に重なる');
  check(text.y >= 0 && text.y + text.height <= viewport.height, '空の文が画面の外にはみ出す');
  check(text.x >= 0 && text.x + text.width <= viewport.width, '空の文が画面の左右にはみ出す');
  if (s.mobile) {
    check(text.y + text.height <= tabsTop, '空の文の下端が下のタブの上端より下');
    check(text.y + text.height <= canvas.y, '空の文がキャンバスの上端より下にかかる（図の外に出ていない）');
    // 中心の点の円と中心の名前の箱が、キャンバスの見えている所（下のタブより上）に入る
    check(circleBox.y + circleBox.height <= Math.min(tabsTop, canvas.y + canvas.height), '中心の点が下のタブにかかる');
    check(center.label === null || center.label.y + center.label.height <= tabsTop, '中心の名前が下のタブにかかる');
    check(circleBox.y >= canvas.y, '中心の点がキャンバスの上端より上');
  } else {
    check(
      text.y >= canvas.y &&
        text.y + text.height <= canvas.y + canvas.height &&
        text.x >= canvas.x &&
        text.x + text.width <= canvas.x + canvas.width,
      '空の文がキャンバスの外にはみ出す',
    );
  }
  check(center.label !== null, '中心の名前が出ていない');
  // T7-5-03: 空の文・図の見方・切り替えの箱どうしが重ならない。スマホでは2つの箱が取れない時に黙って飛ばさない（テスト設計レビューの提案6）
  if (s.mobile) {
    check(sw !== null, '切り替え（図の表示）の箱が取れない（見えていない）');
    check(legend !== null, '「図の見方」の箱が取れない（見えていない）');
  }
  if (sw) check(!overlapRect(text, sw), '空の文が切り替えに重なる');
  if (legend) check(!overlapRect(text, legend), '空の文が「図の見方」に重なる');
  if (legend && sw) check(!overlapRect(legend, sw), '「図の見方」と切り替えが重なる');
  // T7-5-04: 中心の点はキャンバスの真ん中（誤差 1px）
  check(Math.abs(center.cx - (canvas.x + canvas.width / 2)) <= 1, '中心の点が横の真ん中でない');
  check(Math.abs(center.cy - (canvas.y + canvas.height / 2)) <= 1, '中心の点が縦の真ん中でない');
  // T7-5-03・T7-5-07: スマホは帯の中の文を見た目だけ隠し（場所を取らない）、まとめの人数も見た目だけ隠す。PC はまとめが見える
  const inBand = await page.locator('.graph-message .graph-message__empty').boundingBox();
  const dl = await page.locator('dl.graph-summary').boundingBox();
  if (s.mobile) {
    check(inBand !== null && inBand.width <= 1 && inBand.height <= 1, '帯の中の空の文が見えている（場所を取る）');
    check(dl !== null && dl.width <= 1 && dl.height <= 1, 'スマホの空の時にまとめの人数が見えている');
  } else {
    check(dl !== null && dl.width > 1 && dl.height > 1, 'PC でまとめの人数が見えていない');
    check((await page.locator('.graph-summary__empty').count()) === 0, 'PC に見える空の文（まとめの所）がある');
  }
  console.log(
    `T7-5 箱 ${s.where}${s.required ? '' : '（記録）'}: 文 ${round(text)}・キャンバス ${round(canvas)}・中心の円 ${round(circleBox)}・` +
      `中心の名前 ${round(center.label)}・図の見方 ${round(legend)}・切り替え ${round(sw)}・下のタブの上端 ${Math.round(tabsTop)}` +
      `${problems.length > 0 ? ` / 満たさない: ${problems.join('・')}` : ''}`,
  );
  if (s.required) expect(problems, `${s.where} の T7-5-02〜T7-5-04・T7-5-07`).toEqual([]);
}

async function choose(page: Page, l: Layout, view: ViewName): Promise<void> {
  const radios = page.locator('.graph-stage').getByRole('radiogroup', { name: '図の表示' });
  if (await radios.getByRole('radio', { name: view }).isChecked()) return;
  await press(l, radios.getByText(view, { exact: true }));
  await expect(radios.getByRole('radio', { name: view })).toBeChecked();
  await expect
    .poll(() =>
      page.evaluate(() => {
        type CyLike = { nodes: (s: string) => { length: number } };
        const canvas = document.querySelector('.graph-canvas') as (Element & { _cyreg?: { cy?: CyLike } }) | null;
        return canvas?._cyreg?.cy?.nodes('.ring-guide').length ?? -1;
      }),
    )
    .toBe(view === '同心円' ? 3 : 0);
}

/** 探す・一覧から人を探して中心にする（「この人のつながりを見る」） */
async function centerOnBySearch(l: Layout, name: string): Promise<void> {
  const { page } = l;
  await showSearch(l);
  const form = page.getByRole('search');
  await form.getByLabel('キーワード').fill(name.split(' ')[0]!);
  const searched = page.waitForResponse(
    (r) => r.request().method() === 'GET' && new URL(r.url()).pathname === '/api/v1/search',
  );
  await press(l, form.getByRole('button', { name: '探す', exact: true }));
  expect((await searched).status()).toBe(200);
  await press(l, candidate(page.locator('ul[aria-labelledby="search-peers-title"]'), name));
  await expect(page.locator('#detail').getByRole('heading', { level: 3, name: new RegExp(name) })).toBeVisible();
  await press(l, page.locator('#detail').getByRole('button', { name: 'この人のつながりを見る' }));
  await expect(page.locator('#graph-center-title')).toHaveText(`中心: ${name}さん`);
  const graphTab = page.getByRole('navigation', { name: '画面の切り替え' }).getByRole('button', { name: /^つながり/ });
  if (l.isMobile && (await graphTab.getAttribute('aria-current')) !== 'page') await tab(page, 'つながり');
}

/** PC の画面の形（左を開く・たたむ・1024 開） */
async function pcLayouts(page: Page, l: Layout): Promise<{ label: string; apply: () => Promise<void> }[]> {
  const toggle = () => page.getByRole('button', { name: /^探す・一覧を(たたむ|開く)$/ });
  const setCollapsed = async (collapsed: boolean) => {
    const isCollapsed = (await toggle().getAttribute('aria-expanded')) === 'false';
    if (isCollapsed !== collapsed) await press(l, toggle());
  };
  return [
    {
      label: 'PC 1280×800 左を開く',
      apply: async () => {
        await page.setViewportSize({ width: 1280, height: 800 });
        await setCollapsed(false);
      },
    },
    {
      label: 'PC 1280×800 左をたたむ',
      apply: async () => {
        await page.setViewportSize({ width: 1280, height: 800 });
        await setCollapsed(true);
      },
    },
    {
      label: 'PC 1024×768 左を開く',
      apply: async () => {
        await page.setViewportSize({ width: 1024, height: 768 });
        await setCollapsed(false);
      },
    },
  ];
}

/** 1人分（自分か 橋本 さくら が中心）の全部の画面・文字の大きさ・表示を測る */
async function runFor(l: Layout, who: 'self' | 'other'): Promise<void> {
  const { page } = l;
  const monitor = watch(page);
  emptyFor.clear();
  emptyFor.add(who === 'self' ? YAMADA : HASHIMOTO);
  await routeEmpty(page);
  await page.goto('/');
  await login(l, YAMADA);
  if (who === 'other') await centerOnBySearch(l, HASHIMOTO);
  const wanted = who === 'self' ? SELF_TEXT : OTHER_TEXT;
  const whoLabel = who === 'self' ? '自分が中心' : `${HASHIMOTO} が中心`;
  const layouts = l.isMobile
    ? [
        {
          label: 'スマホ 375×812',
          apply: async () => page.setViewportSize({ width: 375, height: 812 }),
          required: true,
        },
        {
          label: 'スマホ 320×568',
          apply: async () => page.setViewportSize({ width: 320, height: 568 }),
          required: false,
        },
      ]
    : (await pcLayouts(page, l)).map((x) => ({ ...x, required: true }));
  for (const layout of layouts) {
    await layout.apply();
    for (const font of [100, 200] as const) {
      await setFont(page, font);
      for (const view of ['同心円', 'ネットワーク'] as const) {
        await choose(page, l, view);
        // 必須: スマホ 375 の 100%・200%、PC の 100%。記録: スマホ 320、PC の 200%
        const required = layout.required && (l.isMobile || font === 100);
        await measure(page, {
          where: `${layout.label}・文字 ${font}%・${view}・${whoLabel}`,
          mobile: l.isMobile,
          required,
          wanted,
        });
      }
    }
    await setFont(page, 100);
  }
  await page.setViewportSize(l.isMobile ? { width: 375, height: 812 } : { width: 1280, height: 800 });
  await choose(page, l, '同心円');

  // T7-5-07: つながりのある図に替えると、スマホでもまとめ（見出しと人数）が見える形に戻る（中心の切り替え・取り直しの後）
  if (who === 'other') {
    await press(l, page.locator('.graph-toolbar').getByRole('button', { name: '自分を中心に戻す' }));
    await expect(page.locator('#graph-center-title')).toHaveText(`中心: ${YAMADA}（あなた）`);
    await expect(page.locator('.graph-summary__empty')).toHaveCount(0);
    await expect(page.locator('dl.graph-summary')).toBeVisible();
    const dl = (await page.locator('dl.graph-summary').boundingBox())!;
    expect(dl.width > 1 && dl.height > 1, 'つながりのある図でまとめの人数が見えない').toBe(true);
    await expect(page.locator('.graph-message .graph-message__empty')).toHaveCount(0);
  }
  monitor.expectClean(`空の文（${whoLabel}）`);
}

for (const [project, mobile] of [
  ['pc', false],
  ['sp', true],
] as const) {
  test.describe(project, () => {
    test.skip(({ isMobile }) => isMobile !== mobile, `${project}だけで流す`);
    test.beforeEach(() => reseed());
    test.afterEach(() => reseed());

    test(`T7-5: ${mobile ? 'スマホ' : 'PC'} で自分が中心のつながりの無い図の空の文が、中心の点・名前・図の見方・切り替えと重ならず全文が見える。中心はキャンバスの真ん中${mobile ? '。まとめの代わりに空の文' : '。まとめは今のまま'}（T7-5-01〜T7-5-04・T7-5-07）`, async ({
      page,
      isMobile,
    }) => {
      test.setTimeout(240_000);
      await runFor({ page, isMobile }, 'self');
    });

    test(`T7-5: ${mobile ? 'スマホ' : 'PC'} で ${HASHIMOTO}（シードでいちばん長い名前）が中心のつながりの無い図でも同じ。自分に戻すとまとめが見える形に戻る（T7-5-01〜T7-5-04・T7-5-07）`, async ({
      page,
      isMobile,
    }) => {
      test.setTimeout(240_000);
      await runFor({ page, isMobile }, 'other');
    });
  });
}
