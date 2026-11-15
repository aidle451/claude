// デモの流れの画面操作の手助け（ADR 0012 の 6: 画面の要素は役割と見える名前で探す）。PC（pc）とスマホ（sp）の違いはここに閉じ込める
// PC: ヘッダーの右のボタン・左の「探す・一覧」・右の詳細（docs/design/ui/app-shell.md・search.md・detail-pane.md）
// スマホ: 下のタブ「つながり／探す・一覧／お知らせ／自分」・詳細シート（docs/design/ui/mobile.md）
import type { APIRequestContext, Locator, Page } from '@playwright/test';
import { expect, request as playwrightRequest } from '@playwright/test';

export const YAMADA = '山田 太郎';
export const SATO = '佐藤 花子';
export const BOUSAI = '防災テックの会';
/**
 * 山田 太郎と佐藤 花子に共通のインターフェース（data-model §4.6。packages/api/src/db/seed-data.ts の DEMO_MAIN_PEER・DEMO_REQUEST_TARGET の
 * インターフェースのうち両方にあるもの「技術で社会課題を解きたい」「データ分析」から1つ。名前は packages/api/src/db/seed-catalog.ts のカタログにある）
 */
export const COMMON_INTERFACE = 'データ分析';
export const DEMO_MESSAGE = 'E2E のデモです。よろしくお願いします。';

export type Layout = { page: Page; isMobile: boolean };

/** 下のタブ（スマホだけ） */
function tabs(page: Page): Locator {
  return page.getByRole('navigation', { name: '画面の切り替え' });
}

export async function tab(page: Page, name: 'つながり' | '探す・一覧' | 'お知らせ' | '自分'): Promise<void> {
  const button = tabs(page).getByRole('button', { name: new RegExp(`^${name}`) });
  await button.tap();
  await expect(button).toHaveAttribute('aria-current', 'page');
}

/** ログイン画面で人を選んでログインし、その人が中心の図が出るまで待つ（ADR 0012 の 6。画面の操作でログインする） */
export async function login({ page, isMobile }: Layout, name: string): Promise<void> {
  await expect(page.getByRole('heading', { name: 'デモユーザーを選んでログイン' })).toBeVisible();
  await page.getByLabel('名前・所属で絞り込む').fill(name.split(' ')[0]!);
  const option = page.locator('.login-card').getByRole('button', { name: new RegExp(`^${name}`) });
  if (isMobile) await option.tap();
  else await option.click();
  await expect(page.locator('#graph-center-title')).toHaveText(`中心: ${name}（あなた）`);
  // 図が描き終わるまで（キャンバスの読み上げ名に中心の名前が入る）
  await expect(page.locator('.graph-canvas')).toHaveAttribute('aria-label', new RegExp(name));
}

export async function logout({ page, isMobile }: Layout): Promise<void> {
  if (isMobile) {
    await tab(page, '自分');
    await page.locator('section.me-pane').getByRole('button', { name: 'ログアウト' }).tap();
  } else {
    await page.getByRole('banner').getByRole('button', { name: 'ログアウト' }).click();
  }
  await expect(page.getByRole('heading', { name: 'デモユーザーを選んでログイン' })).toBeVisible();
}

/** 押す（スマホはタップ、PC はクリック） */
export async function press({ isMobile }: Layout, target: Locator): Promise<void> {
  if (isMobile) await target.tap();
  else await target.click();
}

/** 「探す・一覧」を出す（スマホは下のタブ。PC は左のペインがいつも出ている） */
export async function showSearch(l: Layout): Promise<void> {
  if (l.isMobile) await tab(l.page, '探す・一覧');
  await expect(l.page.locator('#side-title')).toHaveText('探す・一覧');
}

/** 探した結果の応答のうち、E2E で使う所（spec/openapi.yaml の SearchResult） */
export type SearchBody = { peers: { id: string; name: string }[]; peerTotal: number };

export type Searched = {
  /** ピアの候補の一覧（ul。0人の時は描かれない。CandidateList.tsx） */
  list: Locator;
  /** ピアの見出しから下の結果の欄全体（0人の時の「当てはまるピアはいません。」も含む） */
  results: Locator;
  body: SearchBody;
};

/**
 * 共通のインターフェースだけで探す（S4-2-01 (2)・(8)）。応答（200）を待った後、その応答が画面に描かれたこと
 * （見出しの「ピア（n人）」の n が応答の件数）まで待って返す。描かれる前に「候補に無い」を確かめて通ってしまわないため
 */
export async function searchByInterface(l: Layout): Promise<Searched> {
  await showSearch(l);
  const form = l.page.getByRole('search');
  const filter = form.locator('details.search-filter');
  if ((await filter.getAttribute('open')) === null) await press(l, filter.locator('summary'));
  const box = form.getByRole('checkbox', { name: COMMON_INTERFACE });
  await box.check();
  const searched = l.page.waitForResponse(
    (r) => r.request().method() === 'GET' && new URL(r.url()).pathname === '/api/v1/search',
  );
  await press(l, form.getByRole('button', { name: '探す', exact: true }));
  const res = await searched;
  expect(res.status()).toBe(200);
  const body = (await res.json()) as SearchBody;
  const title = l.page.locator('#search-peers-title');
  await expect(title).toBeVisible();
  await expect(title).toHaveText(`ピア（${body.peers.length}人）`);
  return {
    list: l.page.locator('ul[aria-labelledby="search-peers-title"]'),
    results: title.locator('xpath=..'),
    body,
  };
}

/** 探した結果のピアの行（行のボタン） */
export function candidate(list: Locator, name: string): Locator {
  return list.getByRole('button', { name: new RegExp(`^${name}`) });
}

/** 詳細（PC は右のペイン、スマホは詳細シート）の名前の見出し */
export function detailName(page: Page, name: string): Locator {
  return page.locator('#detail').getByRole('heading', { level: 3, name: new RegExp(name) });
}

/** 詳細の「つながる」の欄 */
export function connect(page: Page): Locator {
  return page.locator('#detail section.connect');
}

/** お知らせを開く（PC はヘッダー、スマホは下のタブ） */
export function noticeButton({ page, isMobile }: Layout): Locator {
  return isMobile
    ? tabs(page).getByRole('button', { name: /^お知らせ/ })
    : page.getByRole('banner').getByRole('button', { name: /^お知らせ/ });
}

export async function openNotices(l: Layout): Promise<void> {
  if (l.isMobile) await tab(l.page, 'お知らせ');
  else
    await l.page
      .getByRole('banner')
      .getByRole('button', { name: /^お知らせ/ })
      .click();
  await expect(l.page.locator('#detail-title')).toHaveText('お知らせ');
}

/** 図の一覧（「図の人とピアグループを一覧で選ぶ」）の、何次の段にその人がいるか（スマホは「探す・一覧」のタブで見る） */
export async function expectHopInPeopleList(l: Layout, name: string, hop: 1 | 2 | 3): Promise<void> {
  await showSearch(l);
  const list = l.page.locator('details.graph-people');
  if ((await list.getAttribute('open')) === null) await press(l, list.locator('summary'));
  const section = list.locator('section.graph-people__group').filter({
    has: l.page.locator('h3.graph-people__title', { hasText: new RegExp(`^${hop}次`) }),
  });
  await expect(section.getByRole('button', { name: new RegExp(`^${name}`) })).toBeVisible();
}

/** 詳細シートが開いていれば閉じる（スマホ。図の点を座標で押す前に、シートの下に点が隠れないようにする） */
export async function closeSheetIfOpen({ page, isMobile }: Layout): Promise<void> {
  if (!isMobile) return;
  const close = page.locator('#detail .sheet__close');
  if (await close.isVisible()) await close.tap();
  await expect(close).toBeHidden();
}

/** デモ用ログインの API で人の id を引く（準備だけ。ADR 0012 の 6。Cookie はこの文脈の中だけで持ち、書き出さない） */
export async function peerIds(baseURL: string): Promise<Record<string, string>> {
  const ctx: APIRequestContext = await playwrightRequest.newContext({ baseURL });
  try {
    const res = await ctx.get('/api/v1/peers');
    expect(res.status()).toBe(200);
    const body = (await res.json()) as { peers: { id: string; name: string }[] };
    return Object.fromEntries(body.peers.map((p) => [p.name, p.id]));
  } finally {
    await ctx.dispose();
  }
}

/**
 * 始めの状態の確かめ（S4-2-04）: 山田 太郎と佐藤 花子がつながっておらず、どちら向きの申請も無い。佐藤 花子の未読のお知らせは 0件。
 * 崩れていれば「始めの状態が違う」と分かる文で失敗させる。ブラウザとは別の要求の文脈でログインし、終わったらログアウトして捨てる。
 * ADR 0012 の 6 の「ブラウザの文脈の要求（page.request）」を使わない理由: page.request はブラウザと Cookie を共有するので、
 * ここでのログイン（山田 太郎・佐藤 花子）がブラウザに残り、流れの (1) の画面のログインの前の状態を変えてしまう。
 * 使い捨ての文脈なら Cookie はその中だけにあり、dispose で捨てる（書き出さない）。ADR の書き方の合わせ方は報告で architect へ渡す
 */
export async function expectInitialState(baseURL: string): Promise<{ yamada: string; sato: string }> {
  const ids = await peerIds(baseURL);
  const yamada = ids[YAMADA];
  const sato = ids[SATO];
  expect(yamada, '始めの状態が違う: 山田 太郎がシードにいない').toBeTruthy();
  expect(sato, '始めの状態が違う: 佐藤 花子がシードにいない').toBeTruthy();
  const ctx = await playwrightRequest.newContext({ baseURL });
  try {
    expect((await ctx.post('/api/v1/session', { data: { peerId: yamada } })).status()).toBe(200);
    const detail = (await (await ctx.get(`/api/v1/peers/${sato}`)).json()) as {
      relationToMe: { hop: number | null; pendingRequest: unknown };
    };
    expect(detail.relationToMe.hop, '始めの状態が違う: 佐藤 花子が山田 太郎から2次でない（つながっている？）').toBe(2);
    expect(
      detail.relationToMe.pendingRequest,
      '始めの状態が違う: 山田 太郎と佐藤 花子の間に返事待ちの申請がある',
    ).toBeNull();
    await ctx.delete('/api/v1/session');
    expect((await ctx.post('/api/v1/session', { data: { peerId: sato } })).status()).toBe(200);
    const me = (await (await ctx.get('/api/v1/me')).json()) as { unreadNotificationCount: number };
    expect(me.unreadNotificationCount, '始めの状態が違う: 佐藤 花子の未読のお知らせが 0件でない').toBe(0);
    await ctx.delete('/api/v1/session');
  } finally {
    await ctx.dispose();
  }
  return { yamada, sato };
}
