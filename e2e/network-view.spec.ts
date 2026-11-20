// 図の表示の切り替え（同心円・ネットワーク）の E2E（Sprint 6。S2-3）。受入条件 S2-3-40〜S2-3-46・S2-3-81（矢印キー・Tab の順）・S2-3-90〜S2-3-92
// 置き方・DB の状態・ログイン・監視・図の点の選び方は ADR 0012 と e2e/demo.spec.ts と同じ。プロジェクトは pc（1280×800）と sp（375×812、画素比 2）。
// 画面仕様: graph.md §11（切り替えの部品・Tab の順）、mobile.md §16、graph-style.md §18、network.md §13.5
// 図の点の位置・クラスは page.evaluate で数・文字列・真偽だけを読む（support/graph.ts の決まり 1。Cytoscape.js の物を返さない）。
// シードの直後のデータだけを使い（画面からグループを作らない）、点の id は db:seed の固定の id なので、位置は毎回同じ（sprint-6.md の前提のデータ）
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import {
  YAMADA,
  type Layout,
  closeSheetIfOpen,
  detailName,
  expectInitialState,
  login,
  press,
  searchByInterface,
  showSearch,
  tab,
} from './support/app';
import { pressPoint } from './support/graph';
import { watch } from './support/monitor';
import { reseed } from './support/seed';

type XY = { x: number; y: number };
type ViewName = '同心円' | 'ネットワーク';

/** ネットワーク表示の読み上げ名の先頭（graph.md §11.5） */
const NET_LABEL_HEAD = 'つながりの図（ネットワーク表示。似ている度の高い人ほど近くに置いています）。';
/** 1次の人（シードの 山田 太郎 中心）。詳細と中心の切り替えに使う */
const FIRST_HOP = '坂本 航';

async function prepare(baseURL: string | undefined): Promise<void> {
  reseed();
  await expectInitialState(baseURL!);
}

/** 図の点（輪の目安を除く）の id → position()。数だけの新しい物を返す */
async function positions(page: Page): Promise<Record<string, XY>> {
  return page.evaluate(() => {
    type NodeLike = { id: () => string; hasClass: (c: string) => boolean; position: () => XY };
    type CyLike = { nodes: () => { toArray: () => NodeLike[] } };
    const canvas = document.querySelector('.graph-canvas') as (Element & { _cyreg?: { cy?: CyLike } }) | null;
    const out: Record<string, XY> = {};
    const cy = canvas?._cyreg?.cy;
    if (!cy) return out;
    for (const n of cy.nodes().toArray()) {
      if (n.hasClass('ring-guide')) continue;
      const p = n.position();
      out[String(n.id())] = { x: Number(p.x), y: Number(p.y) };
    }
    return out;
  });
}

/** クラス cls を持つ点の id（輪の目安を除く。並べ替えて返す） */
async function idsWithClass(page: Page, cls: string): Promise<string[]> {
  return page.evaluate((c) => {
    type NodeLike = { id: () => string; hasClass: (x: string) => boolean };
    type CyLike = { nodes: () => { toArray: () => NodeLike[] } };
    const canvas = document.querySelector('.graph-canvas') as (Element & { _cyreg?: { cy?: CyLike } }) | null;
    const cy = canvas?._cyreg?.cy;
    if (!cy) return [];
    return cy
      .nodes()
      .toArray()
      .filter((n) => !n.hasClass('ring-guide') && n.hasClass(c))
      .map((n) => String(n.id()))
      .sort();
  }, cls);
}

/** 輪の目安の数 */
async function ringGuides(page: Page): Promise<number> {
  return page.evaluate(() => {
    type CyLike = { nodes: (s: string) => { length: number } };
    const canvas = document.querySelector('.graph-canvas') as (Element & { _cyreg?: { cy?: CyLike } }) | null;
    return canvas?._cyreg?.cy?.nodes('.ring-guide').length ?? -1;
  });
}

/** 中心の点の画面での位置と直径（キャンバスの左上が 0） */
async function centerOnScreen(page: Page): Promise<{ x: number; y: number; size: number }> {
  return page.evaluate(() => {
    type NodeLike = { data: (f: string) => unknown; renderedPosition: () => XY; renderedWidth: () => number };
    type CyLike = { nodes: () => { toArray: () => NodeLike[] } };
    const canvas = document.querySelector('.graph-canvas') as (Element & { _cyreg?: { cy?: CyLike } }) | null;
    const hit = canvas?._cyreg?.cy
      ?.nodes()
      .toArray()
      .find((n) => n.data('isCenter') === true);
    if (!hit) return { x: Number.NaN, y: Number.NaN, size: 0 };
    const p = hit.renderedPosition();
    return { x: Number(p.x), y: Number(p.y), size: Number(hit.renderedWidth()) };
  });
}

function viewSwitch(page: Page) {
  return page.locator('.graph-stage').getByRole('radiogroup', { name: '図の表示' });
}

function radio(page: Page, name: ViewName) {
  return viewSwitch(page).getByRole('radio', { name });
}

/**
 * 切り替えの選択肢を押す（ラジオの丸は隠れているので、見えている文字（label の中）を押す）。表示が替わるまで待つ。
 * 輪の目安の数に加えて、点の位置が押す前から動き始め、続けて2回読んで同じになるまで待つ（輪の目安と位置の書き換えが
 * 別の描画の回になる実装でも、書き換えの途中の位置を読まない。テスト設計レビュー C1 提案）
 */
async function choose(l: Layout, name: ViewName): Promise<void> {
  const before = JSON.stringify(await positions(l.page));
  await press(l, viewSwitch(l.page).getByText(name, { exact: true }));
  await expect(radio(l.page, name)).toBeChecked();
  await expect.poll(() => ringGuides(l.page)).toBe(name === '同心円' ? 3 : 0);
  let previous = '';
  await expect
    .poll(
      async () => {
        const now = JSON.stringify(await positions(l.page));
        const settled = now !== before && now === previous;
        previous = now;
        return settled;
      },
      { message: '切り替えの後に点の位置が動いて落ち着く', intervals: [100, 100, 250, 500] },
    )
    .toBe(true);
}

function dist(a: XY, b: XY): number {
  return Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2);
}

/** 図が描き終わるまで（キャンバスの読み上げ名に中心の名前が入り、点が並ぶ） */
async function graphReady(page: Page): Promise<void> {
  await expect(page.locator('.graph-canvas')).toHaveAttribute('aria-label', new RegExp(YAMADA));
  await expect.poll(async () => Object.keys(await positions(page)).length).toBeGreaterThan(10);
}

/** 図の応答（network）のうち、似ている度を数えるのに要る所 */
type NetBody = { center: string; nodes: { id: string; interfaces: { category: string; name: string }[] }[] };

function jaccard(a: NetBody['nodes'][number], b: NetBody['nodes'][number]): number {
  const k = (n: NetBody['nodes'][number]) => new Set(n.interfaces.map((i) => `${i.category}\u0000${i.name}`));
  const [x, y] = [k(a), k(b)];
  if (x.size === 0 && y.size === 0) return 0;
  let s = 0;
  for (const v of x) if (y.has(v)) s += 1;
  return s / (x.size + y.size - s);
}

/** S2-3-40・S2-3-41・S2-3-90・S2-3-92 */
async function switchAndBack(l: Layout): Promise<void> {
  const { page } = l;
  const monitor = watch(page);
  await page.goto('/');
  const netRes = page.waitForResponse(
    (r) =>
      r.request().method() === 'GET' && /\/api\/v1\/peers\/[^/]+\/network$/.test(new URL(r.url()).pathname) && r.ok(),
  );
  await login(l, YAMADA);
  const body = (await (await netRes).json()) as NetBody;
  await graphReady(page);
  // S2-3-80 の E2E の確かめ: ログインした直後は「同心円」
  await expect(radio(page, '同心円')).toBeChecked();
  expect(await ringGuides(page)).toBe(3);
  const stage = page.locator('.graph-stage');
  const stageBefore = await stage.boundingBox();
  const ring = await positions(page);

  // S2-3-40: 「ネットワーク」で中心以外のすべての点（人とグループ）が 0.01 より大きく動き、輪の目安が無い
  await choose(l, 'ネットワーク');
  const net = await positions(page);
  const unmoved = Object.keys(ring).filter((id) => id !== body.center && dist(ring[id]!, net[id]!) <= 0.01);
  expect(unmoved, '同心円の位置から動かない点').toEqual([]);
  expect(Object.keys(net).sort()).toEqual(Object.keys(ring).sort());

  // S2-3-41: 似ている度 0.5 以上の人の組の距離の平均 < 似ている度 0 の組の距離の平均
  const high: number[] = [];
  const zero: number[] = [];
  for (let i = 0; i < body.nodes.length; i += 1)
    for (let j = i + 1; j < body.nodes.length; j += 1) {
      const [a, b] = [body.nodes[i]!, body.nodes[j]!];
      const s = jaccard(a, b);
      const d = dist(net[a.id]!, net[b.id]!);
      if (s >= 0.5) high.push(d);
      else if (s === 0) zero.push(d);
    }
  const mean = (xs: number[]) => xs.reduce((p, q) => p + q, 0) / xs.length;
  expect(high.length).toBeGreaterThan(0);
  expect(mean(high), `似ている度 0.5 以上 ${high.length}組・0 の組 ${zero.length}組`).toBeLessThan(mean(zero));

  // S2-3-92: 最初の表示で中心の点がキャンバスの真ん中（誤差 1px）にあり、切り替えの箱にかからない
  const canvasBox = (await page.locator('.graph-canvas').boundingBox())!;
  const c = await centerOnScreen(page);
  expect(Math.abs(c.x - canvasBox.width / 2)).toBeLessThanOrEqual(1);
  expect(Math.abs(c.y - canvasBox.height / 2)).toBeLessThanOrEqual(1);
  const sw = (await viewSwitch(page).boundingBox())!;
  const cx = canvasBox.x + c.x;
  const cy = canvasBox.y + c.y;
  const nx = Math.max(sw.x, Math.min(cx, sw.x + sw.width));
  const ny = Math.max(sw.y, Math.min(cy, sw.y + sw.height));
  expect(Math.hypot(cx - nx, cy - ny), '中心の点が切り替えの箱にかかる').toBeGreaterThanOrEqual(c.size / 2);
  await expect(page.locator('.graph-canvas')).toHaveAttribute(
    'aria-label',
    new RegExp(`^${NET_LABEL_HEAD.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`),
  );

  // 「同心円」に戻すと、すべての点の位置が切り替える前と同じ（S2-3-40）
  await choose(l, '同心円');
  const back = await positions(page);
  const moved = Object.keys(ring).filter((id) => dist(ring[id]!, back[id]!) > 1e-6);
  expect(moved, '同心円に戻した時に元の位置でない点').toEqual([]);

  // S2-3-90: 切り替える前・ネットワーク・同心円に戻した後でキャンバスの大きさが同じ
  await choose(l, 'ネットワーク');
  const stageNet = await stage.boundingBox();
  await choose(l, '同心円');
  const stageBack = await stage.boundingBox();
  for (const box of [stageNet, stageBack]) {
    expect(box, 'キャンバスの台の大きさ').toEqual(stageBefore);
  }
  if (l.isMobile) {
    // スマホでは切り替えの箱と「図の見方」の箱が重ならない
    const legend = (await page.locator('.graph-legend-toggle__summary').boundingBox())!;
    const s = (await viewSwitch(page).boundingBox())!;
    const overlap =
      legend.x < s.x + s.width &&
      s.x < legend.x + legend.width &&
      legend.y < s.y + s.height &&
      s.y < legend.y + legend.height;
    expect(overlap, '切り替えと「図の見方」が重なる').toBe(false);
  }
  monitor.expectClean('切り替えと戻し');
}

/** S2-3-42・S2-3-46: 読み込み直しで同じ位置になり、表示は「同心円」から */
async function reloadKeepsLayout(l: Layout): Promise<void> {
  const { page } = l;
  const monitor = watch(page);
  await page.goto('/');
  await login(l, YAMADA);
  await graphReady(page);
  await choose(l, 'ネットワーク');
  const first = await positions(page);
  await page.reload();
  await graphReady(page);
  // S2-3-46: 読み込み直すと「同心円」で始まる
  await expect(radio(page, '同心円')).toBeChecked();
  await expect.poll(() => ringGuides(page)).toBe(3);
  // S2-3-42: 同じ幅でもう一度ネットワーク表示にすると、すべての点の位置が1回目と同じ（誤差 0.01）
  await choose(l, 'ネットワーク');
  const second = await positions(page);
  expect(Object.keys(second).sort()).toEqual(Object.keys(first).sort());
  const off = Object.keys(first).filter((id) => dist(first[id]!, second[id]!) > 0.01);
  expect(off, '1回目と位置が違う点').toEqual([]);
  monitor.expectClean('読み込み直し');
}

/** S2-3-43・S2-3-91: 人を選んで詳細（スマホは詳細シート）が出ている時に切り替える */
async function selectionKept(l: Layout): Promise<void> {
  const { page } = l;
  const monitor = watch(page);
  await page.goto('/');
  await login(l, YAMADA);
  await graphReady(page);
  await pressPoint(page, FIRST_HOP, l.isMobile);
  await expect(detailName(page, FIRST_HOP)).toBeVisible();
  const selected = await idsWithClass(page, 'is-selected');
  expect(selected).toHaveLength(1);
  if (l.isMobile) await expect(page.locator('#detail')).toHaveAttribute('data-sheet', 'low');
  // S2-3-91: スマホでは詳細シートを閉じずに切り替えを押せる（押す所の上に別の部品が重なっていれば press が失敗する）
  await choose(l, 'ネットワーク');
  expect(await idsWithClass(page, 'is-selected')).toEqual(selected);
  await expect(detailName(page, FIRST_HOP)).toBeVisible();
  if (l.isMobile) {
    await expect(page.locator('#detail')).toHaveAttribute('data-presentation', 'sheet');
    await expect(page.locator('#detail')).toHaveAttribute('data-sheet', /low|high/);
    await expect(
      page.getByRole('navigation', { name: '画面の切り替え' }).getByRole('button', { name: 'つながり' }),
    ).toHaveAttribute('aria-current', 'page');
  }
  await choose(l, '同心円');
  expect(await idsWithClass(page, 'is-selected')).toEqual(selected);
  await expect(detailName(page, FIRST_HOP)).toBeVisible();
  monitor.expectClean('選んだまま切り替え');
}

/** S2-3-44: 探した候補の黄の輪は切り替えても同じ点に出る */
async function matchKept(l: Layout): Promise<void> {
  const { page } = l;
  const monitor = watch(page);
  await page.goto('/');
  await login(l, YAMADA);
  await graphReady(page);
  await searchByInterface(l);
  if (l.isMobile) await tab(page, 'つながり');
  await expect.poll(async () => (await idsWithClass(page, 'match')).length).toBeGreaterThan(0);
  const before = await idsWithClass(page, 'match');
  await closeSheetIfOpen(l);
  await choose(l, 'ネットワーク');
  expect(await idsWithClass(page, 'match')).toEqual(before);
  await choose(l, '同心円');
  expect(await idsWithClass(page, 'match')).toEqual(before);
  monitor.expectClean('候補のまま切り替え');
}

/** S2-3-45: ネットワーク表示のまま「この人のつながりを見る」で中心が替わる */
async function recenterKeepsView(l: Layout): Promise<void> {
  const { page } = l;
  const monitor = watch(page);
  await page.goto('/');
  await login(l, YAMADA);
  await graphReady(page);
  await choose(l, 'ネットワーク');
  // 図の一覧から選ぶ（図の操作が主題でない場面。support/graph.ts の決まり 3）
  await showSearch(l);
  const list = page.locator('details.graph-people');
  if ((await list.getAttribute('open')) === null) await press(l, list.locator('summary'));
  await press(l, list.getByRole('button', { name: new RegExp(`^${FIRST_HOP}`) }));
  if (l.isMobile)
    await expect(
      page.getByRole('navigation', { name: '画面の切り替え' }).getByRole('button', { name: 'つながり' }),
    ).toHaveAttribute('aria-current', 'page');
  await expect(detailName(page, FIRST_HOP)).toBeVisible();
  await press(l, page.locator('#detail').getByRole('button', { name: 'この人のつながりを見る' }));
  await expect(page.locator('#graph-center-title')).toHaveText(`中心: ${FIRST_HOP}さん`);
  await expect(page.locator('.graph-canvas')).toHaveAttribute('aria-label', new RegExp(`中心は${FIRST_HOP}さん`));
  await expect(page.locator('.graph-canvas')).toHaveAttribute(
    'aria-label',
    new RegExp(`^${NET_LABEL_HEAD.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`),
  );
  await expect(radio(page, 'ネットワーク')).toBeChecked();
  await expect.poll(() => ringGuides(page)).toBe(0);
  const c = await centerOnScreen(page);
  const box = (await page.locator('.graph-canvas').boundingBox())!;
  expect(Math.abs(c.x - box.width / 2)).toBeLessThanOrEqual(1);
  expect(Math.abs(c.y - box.height / 2)).toBeLessThanOrEqual(1);
  monitor.expectClean('中心の切り替え');
}

/** S2-3-81: Tab で切り替えに入ると選ばれている方に止まり、矢印キーでもう一方が選ばれて表示が替わる。フォーカスはラジオに残る */
async function keyboard(l: Layout): Promise<void> {
  const { page } = l;
  const monitor = watch(page);
  await page.goto('/');
  await login(l, YAMADA);
  await graphReady(page);
  const message = page.locator('.graph-message');
  const before = (await message.textContent()) ?? '';
  // Tab の順: PC「全体を表示 → 切り替え」、スマホ「図の見方 → 切り替え」
  const start = l.isMobile
    ? page.locator('.graph-legend-toggle__summary')
    : page.locator('.graph-pane').getByRole('button', { name: '全体を表示' });
  await start.focus();
  await page.keyboard.press('Tab');
  await expect(radio(page, '同心円')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(radio(page, 'ネットワーク')).toBeChecked();
  await expect(radio(page, 'ネットワーク')).toBeFocused();
  await expect.poll(() => ringGuides(page)).toBe(0);
  expect((await message.textContent()) ?? '', '切り替えで .graph-message に文を入れない').toBe(before);
  await page.keyboard.press('ArrowLeft');
  await expect(radio(page, '同心円')).toBeChecked();
  await expect.poll(() => ringGuides(page)).toBe(3);
  // Tab で切り替えから出る（ラジオの2つ目に止まらない）
  await page.keyboard.press('Tab');
  await expect(radio(page, 'ネットワーク')).not.toBeFocused();
  await expect(radio(page, '同心円')).not.toBeFocused();
  monitor.expectClean('キーボード');
}

for (const [project, mobile] of [
  ['PC のプロジェクト（pc）', false],
  ['スマホのプロジェクト（sp）', true],
] as const) {
  test.describe(project, () => {
    test.skip(({ isMobile }) => isMobile !== mobile, `${project}だけで流す`);
    test.beforeEach(async ({ baseURL }) => prepare(baseURL));
    const where = mobile ? 'スマホ 375' : 'PC 1280';

    test(`S2-3: ${where} で「ネットワーク」にすると中心以外のすべての点が動き輪の目安が消え、似ている人ほど近い。中心はキャンバスの真ん中で切り替えの箱にかからない。「同心円」に戻すと元の位置で、キャンバスの大きさは変わらない（S2-3-40・S2-3-41・S2-3-90・S2-3-92）`, async ({
      page,
      isMobile,
    }) => {
      test.setTimeout(120_000);
      await switchAndBack({ page, isMobile });
    });

    test(`S2-3: ${where} で読み込み直すと「同心円」から始まり、もう一度ネットワークにすると点の位置が1回目と同じ（S2-3-42・S2-3-46）`, async ({
      page,
      isMobile,
    }) => {
      test.setTimeout(120_000);
      await reloadKeepsLayout({ page, isMobile });
    });

    test(`S2-3: ${where} で人を選んで詳細${mobile ? '（詳細シート）' : ''}が出ている時に切り替えると、同じ人が選択中のままで詳細の見出しも同じ${mobile ? '。シートを閉じずに切り替えを押せ、シートは開いたまま、下のタブは「つながり」のまま' : ''}（S2-3-43${mobile ? '・S2-3-91' : ''}）`, async ({
      page,
      isMobile,
    }) => {
      test.setTimeout(120_000);
      await selectionKept({ page, isMobile });
    });

    test(`S2-3: ${where} で探した候補の黄の輪は、ネットワークにしても同心円に戻しても同じ点に出る（S2-3-44）`, async ({
      page,
      isMobile,
    }) => {
      test.setTimeout(120_000);
      await matchKept({ page, isMobile });
    });

    test(`S2-3: ${where} でネットワーク表示のまま「この人のつながりを見る」をすると、ネットワーク表示のまま中心が替わる（読み上げ名の中心も替わる）（S2-3-45）`, async ({
      page,
      isMobile,
    }) => {
      test.setTimeout(120_000);
      await recenterKeepsView({ page, isMobile });
    });

    test(`S2-3: ${where} で Tab で切り替えに入ると選ばれている「同心円」に止まり、→ で「ネットワーク」が選ばれて表示が替わり、フォーカスはラジオに残る。切り替えで .graph-message に文を入れない（S2-3-81）`, async ({
      page,
      isMobile,
    }) => {
      test.setTimeout(120_000);
      await keyboard({ page, isMobile });
    });
  });
}
