// デモの流れ「探す → 申請 → 承認 → 図に出る」の E2E（Sprint 5）。受入条件 S4-2-01・S4-2-02・S4-2-03・S4-2-04・T5-1-02
// 置き方・DB の状態・ログイン・監視・図の点の選び方は ADR 0012。プロジェクトは pc（1280×800）と sp（375×812、画素比 2、isMobile・hasTouch）。
// 流れは1つの関数で、PC かスマホかを isMobile で分ける。PC のテストはスマホのプロジェクトでは describe ごと飛ばし、その逆も同じ（飛ばす側では beforeEach も走らない）。
// 各テストの始めにシードを入れ直し（beforeEach）、始めの状態を確かめてから流れに入る（S4-2-04）。全体の後の入れ直しは support/global-teardown.ts
import type { Page, Response } from '@playwright/test';
import { expect, test } from '@playwright/test';
import {
  BOUSAI,
  DEMO_MESSAGE,
  SATO,
  YAMADA,
  type Layout,
  candidate,
  closeSheetIfOpen,
  connect,
  detailName,
  expectHopInPeopleList,
  expectInitialState,
  login,
  logout,
  noticeButton,
  openNotices,
  press,
  searchByInterface,
  showSearch,
  tab,
} from './support/app';
import { pressPoint } from './support/graph';
import { watch } from './support/monitor';
import { reseed } from './support/seed';

let ids: { yamada: string; sato: string };

/**
 * シードの入れ直しと始めの状態の確かめ（S4-2-04）。飛ばすテストでは走らせないため、各 describe の中で
 * プロジェクトによる飛ばし（test.skip にフィクスチャを受け取る形。フックより前に判定される）の後に置く
 */
async function prepare(baseURL: string | undefined): Promise<void> {
  reseed();
  ids = await expectInitialState(baseURL!);
}

/** 中心の人の network の応答（取り直し）を待つ準備 */
function networkOf(page: Page, peerId: string): Promise<Response> {
  return page.waitForResponse(
    (r) => r.request().method() === 'GET' && new URL(r.url()).pathname === `/api/v1/peers/${peerId}/network` && r.ok(),
  );
}

/** network の応答の edges に2人の線があるか（線は peer_a < peer_b の向き。data-model の connections の決まり） */
async function hasEdge(res: Response, a: string, b: string): Promise<boolean> {
  const body = (await res.json()) as { edges: { source: string; target: string }[] };
  const [s, t] = [a, b].sort();
  return body.edges.some((e) => (e.source === s && e.target === t) || (e.source === t && e.target === s));
}

/** 図の点を座標で押し、詳細にその人が出て「あなたから1次」と分かることを確かめる（T5-1-02 (1)） */
async function pressPersonAndExpectFirst(l: Layout, name: string): Promise<void> {
  if (l.isMobile) await tab(l.page, 'つながり');
  await closeSheetIfOpen(l);
  await pressPoint(l.page, name, l.isMobile);
  await expect(detailName(l.page, name)).toBeVisible();
  await expect(l.page.locator('#detail')).toContainText('あなたから1次');
  await expect(l.page.locator('#detail')).not.toContainText('APIに接続できません');
}

async function demoFlow(l: Layout): Promise<void> {
  const { page } = l;
  const monitor = watch(page);
  await page.goto('/');

  // (1) 山田 太郎でログイン → 図に山田 太郎が中心で出る
  await login(l, YAMADA);
  if (l.isMobile) {
    // スマホではヘッダーの右のボタン（お知らせ・ピアグループを作る・ログアウト）を描かない（S4-1-23）
    const banner = page.getByRole('banner');
    await expect(banner.getByRole('button', { name: /^お知らせ/ })).toHaveCount(0);
    await expect(banner.getByRole('button', { name: 'ピアグループを作る' })).toHaveCount(0);
    await expect(banner.getByRole('button', { name: 'ログアウト' })).toHaveCount(0);
    await expect(
      page.getByRole('navigation', { name: '画面の切り替え' }).getByRole('button', { name: 'つながり' }),
    ).toHaveAttribute('aria-current', 'page');
  }

  // (2) 共通のインターフェースだけで探す → ピアの候補に佐藤 花子が出て「2次」と分かる
  const first = await searchByInterface(l);
  const peers = first.list;
  const satoRow = candidate(peers, SATO);
  await expect(satoRow).toBeVisible();
  await expect(satoRow).toContainText('あなたから2次');

  // (3) 候補の佐藤 花子を選ぶ → 詳細（スマホは「つながり」のタブの詳細シート）に佐藤 花子と「つながりを申請する」
  await press(l, satoRow);
  if (l.isMobile) {
    await expect(
      page.getByRole('navigation', { name: '画面の切り替え' }).getByRole('button', { name: 'つながり' }),
    ).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('#detail')).toHaveAttribute('data-presentation', 'sheet');
    // シートの「閉じる」の読み上げの名前は空白なしの「閉じる（詳細）」（S4-1-33。動作確認 C1 の L1 の回帰）。
    // CSS を当てた本物の Chromium の画面で、Playwright の名前の計算で確かめる（ブラウザの読み上げの木そのものは
    // 手順書 C2-b の ariaSnapshot で見る）。jsdom は CSS を当てないので空白の再現はここでしか見られない
    await expect(page.locator('#detail .sheet__close')).toHaveAccessibleName(/^閉じる（詳細）$/);
  }
  await expect(detailName(page, SATO)).toBeVisible();
  const requestButton = connect(page).getByRole('button', { name: 'つながりを申請する' });
  await expect(requestButton).toBeVisible();

  // (4) メッセージを入れて申請する → POST が 201、詳細が申請している状態、候補の佐藤 花子に申請中の印
  await press(l, requestButton);
  await connect(page)
    .getByLabel(/^メッセージ/)
    .fill(DEMO_MESSAGE);
  const sent = page.waitForResponse(
    (r) => r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/v1/connection-requests',
  );
  await press(l, connect(page).getByRole('button', { name: '申請を送る' }));
  expect((await sent).status()).toBe(201);
  await expect(connect(page).getByRole('button', { name: '申請を取り消す' })).toBeVisible();
  await showSearch(l);
  await expect(candidate(peers, SATO)).toContainText('申請中');
  monitor.expectClean('申請まで');

  // (5) ログアウトして佐藤 花子でログイン → お知らせの未読が 1件
  await logout(l);
  await login(l, SATO);
  await expect(noticeButton(l)).toHaveAccessibleName('お知らせ（未読 1件）');

  // (6) お知らせを開く → 山田 太郎からの申請がメッセージ付きで出る → 承認 → 200、その項目が成立の表示
  await openNotices(l);
  const item = page.locator('li.notice', { hasText: `${YAMADA}さんから、つながりの申請が届きました。` });
  await expect(item).toBeVisible();
  await expect(item).toContainText(DEMO_MESSAGE);
  const accepted = page.waitForResponse(
    (r) =>
      r.request().method() === 'POST' &&
      /^\/api\/v1\/connection-requests\/[^/]+\/accept$/.test(new URL(r.url()).pathname),
  );
  const refetchSato = networkOf(page, ids.sato);
  await press(l, item.getByRole('button', { name: '承認する' }));
  expect((await accepted).status()).toBe(200);
  await expect(item).toContainText(`${YAMADA}さんとつながりました。`);

  // (7) 取り直した佐藤 花子の network に2人の線があり、図の一覧で山田 太郎が1次
  expect(await hasEdge(await refetchSato, ids.yamada, ids.sato), '取り直した network に2人の線が無い').toBe(true);
  if (l.isMobile) {
    // 承認の後に「図で見る」を押して「つながり」のタブに替わる（T5-2-21）
    await item.getByRole('button', { name: '図で見る' }).tap();
    await expect(
      page.getByRole('navigation', { name: '画面の切り替え' }).getByRole('button', { name: 'つながり' }),
    ).toHaveAttribute('aria-current', 'page');
  } else {
    await page.locator('#detail').getByRole('button', { name: '閉じる' }).click();
  }
  await expectHopInPeopleList(l, YAMADA, 1);
  // T5-1-02 (1): 図の山田 太郎の点を座標で押す → 詳細に山田 太郎が1次で出る
  await pressPersonAndExpectFirst(l, YAMADA);
  monitor.expectClean('承認まで');

  // (8) ログアウトして山田 太郎でログイン → 図に佐藤 花子が1次で出る
  await logout(l);
  const yamadaNet = networkOf(page, ids.yamada);
  await login(l, YAMADA);
  expect(await hasEdge(await yamadaNet, ids.yamada, ids.sato), '山田 太郎の network に2人の線が無い').toBe(true);
  await expectHopInPeopleList(l, SATO, 1);
  await pressPersonAndExpectFirst(l, SATO);
  // 同じ条件で探すと佐藤 花子は候補に出ない（1次は除く。ADR 0011）。
  // searchByInterface は応答が画面に描かれる（見出しの「ピア（n人）」が応答の件数になる）まで待つので、描かれる前に通ることは無い
  const again = await searchByInterface(l);
  expect(
    again.body.peers.some((p) => p.id === ids.sato),
    '探した結果の応答に1次の佐藤 花子が入っている',
  ).toBe(false);
  // (2) との違いは山田 太郎と佐藤 花子がつながったことだけなので、条件に合うピアの総数はちょうど1人減る
  expect(again.body.peerTotal, '探した結果の総数が (2) から1人減っていない').toBe(first.body.peerTotal - 1);
  await expect(candidate(again.results, SATO)).toHaveCount(0);
  // 結果が描かれた上で佐藤 花子だけが無いこと: 応答の先頭の候補が見える（0人なら「当てはまるピアはいません。」が見える）
  const head = again.body.peers[0];
  if (head) await expect(candidate(again.list, head.name)).toBeVisible();
  else await expect(again.results).toContainText('当てはまるピアはいません。');
  // お知らせに佐藤 花子が承認した（成立した）項目がある
  await openNotices(l);
  await expect(
    page.locator('li.notice', { hasText: `${SATO}さんが、あなたのつながりの申請を承認しました。` }),
  ).toBeVisible();
  // T5-1-02 (2): 図の「防災テックの会」の四角を座標で押す → グループの詳細が出る
  if (l.isMobile) await tab(page, 'つながり');
  else await page.locator('#detail').getByRole('button', { name: '閉じる' }).click();
  await closeSheetIfOpen(l);
  await pressPoint(page, BOUSAI, l.isMobile);
  await expect(page.locator('#detail-title')).toHaveText('ピアグループの詳細');
  await expect(page.locator('#detail').getByRole('heading', { level: 3, name: new RegExp(BOUSAI) })).toBeVisible();
  await expect(page.locator('#detail')).not.toContainText('APIに接続できません');

  monitor.expectClean('流れの終わり');
}

test.describe('PC のプロジェクト（pc）', () => {
  test.skip(({ isMobile }) => isMobile, 'PC のプロジェクト（pc）だけで流す');
  test.beforeEach(async ({ baseURL }) => prepare(baseURL));

  test('S4-2: PC 1280 でデモの流れ（探す → 申請 → 承認 → 図に出る）が通る。監視で問題が無く、図の点は座標のクリックで選べる（S4-2-01・S4-2-03・S4-2-04・T5-1-02）', async ({
    page,
    isMobile,
  }) => {
    test.setTimeout(180_000);
    await demoFlow({ page, isMobile });
  });
});

test.describe('スマホのプロジェクト（sp）', () => {
  test.skip(({ isMobile }) => !isMobile, 'スマホのプロジェクト（sp）だけで流す');
  test.beforeEach(async ({ baseURL }) => prepare(baseURL));

  test('S4-2: スマホ 375 でデモの流れを下のタブと詳細シートで通す。監視で問題が無く、図の点は座標のタップで選べる（S4-2-02・S4-2-03・S4-2-04・T5-1-02）', async ({
    page,
    isMobile,
  }) => {
    test.setTimeout(180_000);
    await demoFlow({ page, isMobile });
  });
});
