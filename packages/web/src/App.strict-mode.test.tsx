// 本番（main.tsx）と同じ StrictMode で主な流れを描き、要求の回数を確かめるテスト（総合レビュー C2 要修正1 (d)。サイクル3 で追加）。
// サイクル3 開発で MainScreen を hook に分ける前に、要求の回数と表示を守る（振る舞いを変えない作業なので、分けた後も同じ回数で通ること）。
//
// StrictMode の開発時は、部品を描いた直後に effect を「実行 → 片付け → 実行」と2回走らせる。そのため、描いた時に effect から出す読み込み
// （GET /me・ログイン画面の GET /peers・最初の図・お知らせの一覧）は2回出ることがある（1回目の応答は、片付けか2回目の要求で古いものになり、捨てる）。これは開発時だけの
// 振る舞いで、本番のビルドでは1回。このテストでは次を決まりとする:
// - 描いた時の読み込み: StrictMode なしでは1回。StrictMode では1回か2回（3回以上は、分け方の誤りで effect が描画のたびに走り直している）
// - 利用者の操作で出す要求（ログイン・既読・作る・図の取り直し・誘える人の一覧・インターフェースの一覧・誘う・
//   人やピアグループを選んだ時の詳細・中心の切り替えの図・詳細の「もう一度読み込む」）: StrictMode でもなしでも1回
// - 今その詳細を出しているものを選び直しても、詳細の要求は出さない（graph.md §4）
// - 捨てた1回目の応答が後から届いても、表示を書き換えない
import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react';
import { StrictMode, createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { ERR, deferred, json, stubMatchMedia, type FakeApi } from './test/fake-api';
import {
  DETAIL,
  GROUP_CREATED,
  GROUP_ID,
  GROUP_NAME,
  INTERFACE_CATALOG,
  INVITATION_ID,
  NAME,
  NETWORK_SATO,
  NETWORK_SELF,
  NETWORK_SELF_GROUPS,
  NETWORK_SELF_WITH_CREATED,
  PATH,
  PATH2,
  createdNotice,
  installLoggedIn,
  installLoggedInWithGroups,
  installLoggedOut,
  invitationBody,
  invitationNotice,
  noticeList,
} from './test/fixtures';
import { latestCy, personNodes, resetCreated } from './test/cy-registry';
import {
  badgeText,
  findDetailHeading,
  findInterfaceBox,
  findInviteRow,
  nameInput,
  noticeItems,
  openCreate,
  openNotices,
  purposeInput,
  selectGroupFromList,
  setValue,
  settle,
  submitButton,
  waitForDetailTitle,
} from './test/groups-screen';
import {
  LOGIN_TITLE,
  detailPane,
  findDetailName,
  screen,
  selectFromList,
  text,
  waitForCenter,
  waitForScreen,
} from './test/screen';

vi.mock('./graph/createCy', async () => {
  const m = await import('./test/cy-registry');
  return { createCy: await m.loadFakeCreateCy() };
});

beforeEach(() => {
  stubMatchMedia(true);
  resetCreated();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const SELF_NETWORK = PATH.network('self');
/** お知らせ: 返事待ちの誘い（既読にしない）と、未読の新しいピアグループ（既読にする）の2件 */
const NOTICES = noticeList([
  invitationNotice(1, 'lab', 'sato', 'pending', false),
  createdNotice(2, 'kodomo', 'sato', false),
]);

function draw(strict: boolean) {
  render(strict ? createElement(StrictMode, null, createElement(App)) : createElement(App));
}

/** 描いた時の読み込みの回数の決まり（StrictMode なしは1回、StrictMode は1〜2回） */
function expectMountCount(api: FakeApi, path: string, before: number, strict: boolean, what: string) {
  const n = api.callsOf(path).length - before;
  if (strict) {
    expect(n, `${what}が出ていない`).toBeGreaterThanOrEqual(1);
    expect(n, `${what}が3回以上（effect が描画のたびに走り直している）`).toBeLessThanOrEqual(2);
  } else {
    expect(n, `${what}の回数`).toBe(1);
  }
}

/** ログイン前から始める偽の API（Sprint 2 の API も答える） */
function install(): FakeApi {
  const api = installLoggedOut();
  api.on(PATH2.interfaces, json(200, INTERFACE_CATALOG));
  api.on(PATH2.notifications, json(200, NOTICES));
  api.on(PATH2.read, json(200, { unreadCount: 1 }));
  api.on(PATH2.createGroup, json(201, GROUP_CREATED));
  api.on(
    PATH2.invite(GROUP_ID.created),
    json(201, invitationBody(INVITATION_ID.bousai, 'created', 'self', 'sato', 'pending', 1)),
  );
  return api;
}

describe('StrictMode で主な流れを通しても、要求は重ならない（総合レビュー C2 要修正1 (d)）', () => {
  for (const strict of [true, false]) {
    const label = strict ? 'StrictMode（本番と同じ）' : 'StrictMode なし';

    it(`PG-2: ${label}で ログイン → 最初の図 → お知らせ → 作る → 誘う → お知らせを開き直す の各操作の要求の回数（作るは1回・取り直しは1回・誘える人の一覧は1回）（PG-2-20・PG-3-21・PG-3-22・PG-4-21・PG-4-25）`, async () => {
      const api = install();
      draw(strict);

      // ログイン画面（GET /me が 401 → 一覧）
      await waitForScreen('login');
      await screen.findByRole('heading', { level: 2, name: LOGIN_TITLE });
      await screen.findByRole('button', { name: new RegExp(`^${NAME.self}`) });
      await settle(100);
      expectMountCount(api, PATH.me, 0, strict, '起動時の GET /me');
      expectMountCount(api, PATH.peers, 0, strict, 'ログイン画面の GET /peers');

      // ログイン → 最初の図
      const peersAtLogin = api.callsOf(PATH.peers).length;
      const meAtLogin = api.callsOf(PATH.me).length;
      fireEvent.click(await screen.findByRole('button', { name: new RegExp(`^${NAME.self}`) }));
      await waitForScreen('main');
      await waitForCenter('self');
      await waitFor(() => expect(personNodes(latestCy()).length).toBe(NETWORK_SELF.nodes.length));
      await settle(100);
      expect(api.callsOf(PATH.login), 'POST /session の回数').toHaveLength(1);
      expectMountCount(api, SELF_NETWORK, 0, strict, '最初の図の GET network');
      expect(api.callsOf(PATH.me).length, 'ログインの後に GET /me を呼んだ').toBe(meAtLogin);
      // Sprint 4 で読み替えた（オーケストレーターの決定。開発の報告 sprint-4-C1-dev-web.md §3.5 の (a)。S2-1-20・search.md §9）:
      // ログインの後は「相手を探す」のサブネットの選択肢のための1回だけ（StrictMode でも重ならない）。作った直後の誘う一覧はこれを使い回す
      await waitFor(() => expect(api.callsOf(PATH.peers).length).toBe(peersAtLogin + 1));
      await settle(100);
      expect(api.callsOf(PATH.peers).length, 'ログインの後の GET /peers が1回でない').toBe(peersAtLogin + 1);

      // お知らせを開く（一覧は描いた時の読み込み。Sprint 3 の読み替え（FB2-6-20）: 一覧を出しただけでは既読にしない。
      // 未読の項目を開くと、利用者の操作に続く要求として1回）
      await openNotices();
      await waitFor(() => expect(noticeItems()).toHaveLength(2));
      await settle(100);
      expectMountCount(api, PATH2.notifications, 0, strict, 'お知らせの GET /notifications');
      expect(api.callsOf(PATH2.read), '一覧を出しただけで POST /notifications/read を呼んだ').toHaveLength(0);
      fireEvent.click(noticeItems()[1]!.querySelector('button.notice__toggle')!);
      await settle(100);
      expect(api.callsOf(PATH2.read), 'POST /notifications/read の回数').toHaveLength(1);
      expect(api.callsOf(PATH2.read)[0]!.body).toEqual({ ids: [NOTICES.notifications[1]!.id] });
      await waitFor(() => expect(badgeText()).toBe('1'));

      // 作る（インターフェースの一覧・作る・図の取り直し・誘える人の一覧はどれも1回）
      const networkBeforeCreate = api.callsOf(SELF_NETWORK).length;
      api.on(SELF_NETWORK, json(200, NETWORK_SELF_WITH_CREATED));
      await openCreate();
      setValue(nameInput(), '新しい会');
      setValue(purposeInput(), '目的');
      fireEvent.click(await findInterfaceBox('地域を元気にしたい'));
      fireEvent.click(submitButton());
      await waitForDetailTitle('ピアグループの詳細');
      await findInviteRow(NAME.sato);
      await waitFor(() => expect(latestCy().getElementById(GROUP_ID.created).length).toBe(1));
      await settle(100);
      expect(api.callsOf(PATH2.interfaces), 'GET /interfaces の回数').toHaveLength(1);
      expect(api.callsOf(PATH2.createGroup), 'POST /peer-groups の回数').toHaveLength(1);
      expect(api.callsOf(SELF_NETWORK).length - networkBeforeCreate, '作った後の図の取り直しの回数').toBe(1);
      expect(api.callsOf(PATH.peers).length - peersAtLogin, '作った直後の GET /peers の回数').toBe(1);

      // 誘う
      fireEvent.click(await findInviteRow(NAME.sato));
      await within(detailPane()).findByText(`${NAME.sato}さんを誘いました。返事を待っています。`);
      await settle(100);
      expect(api.callsOf(PATH2.invite(GROUP_ID.created)), '誘うの回数').toHaveLength(1);

      // お知らせを開き直す（開くたびに取り直す。描いた時の読み込みの決まりのとおり）
      const noticesBefore = api.callsOf(PATH2.notifications).length;
      await openNotices();
      await waitFor(() => expect(noticeItems()).toHaveLength(2));
      await settle(100);
      expectMountCount(api, PATH2.notifications, noticesBefore, strict, '開き直したお知らせの GET /notifications');
      expect(api.callsOf(PATH2.createGroup), '後から POST /peer-groups が増えた').toHaveLength(1);
      expect(api.callsOf(PATH.peers).length - peersAtLogin, '後から GET /peers が増えた').toBe(1);
      expect(text(detailPane())).toContain('まちの実証実験ラボ');
    });

    // テスト設計レビュー C3 要修正1: 詳細の読み込みを「選んだものが変わったら読む」effect へ移す分け方では、StrictMode で
    // 選ぶたびに詳細の要求が2回出たり、選び直しで要求が出たりする。StrictMode なしの画面のテストでは気付けないので、ここで守る
    it(`PG-6: ${label}で 図の一覧で人を選ぶ → ピアグループを選ぶ → 同じグループを選び直す → 人を選ぶ → 同じ人を選び直す → 「この人のつながりを見る」→ 詳細が 503 で「もう一度読み込む」の各要求の回数（詳細・中心の切り替えの図・もう一度読み込むはどれも1回、選び直しでは増えない）（S1-3-20・S1-4-10・PG-6-23・PG-5-20）`, async () => {
      const api = installLoggedInWithGroups();
      draw(strict);
      await waitForScreen('main');
      await waitForCenter('self');
      await waitFor(() => expect(latestCy().getElementById(GROUP_ID.bousai).length).toBe(1));
      await settle(100);
      expectMountCount(api, SELF_NETWORK, 0, strict, '最初の図の GET network');
      const selfNetworkAfterMount = api.callsOf(SELF_NETWORK).length;
      const satoDetail = PATH.detail('sato');
      const bousaiDetail = PATH2.group(GROUP_ID.bousai);

      // 人を選ぶ
      await selectFromList('sato');
      await findDetailName('sato');
      await settle(100);
      expect(api.callsOf(satoDetail), '人を選んだ時の GET /peers/<id> の回数').toHaveLength(1);

      // ピアグループを選ぶ
      await selectGroupFromList(GROUP_NAME.bousai);
      await findDetailHeading(GROUP_NAME.bousai);
      await settle(100);
      expect(api.callsOf(bousaiDetail), 'ピアグループを選んだ時の GET /peer-groups/<id> の回数').toHaveLength(1);
      expect(api.callsOf(satoDetail), 'ピアグループを選んだ時に人の詳細を読んだ').toHaveLength(1);

      // 同じグループを選び直す（詳細を出したまま。取り直さない）
      await selectGroupFromList(GROUP_NAME.bousai);
      await settle(100);
      expect(api.callsOf(bousaiDetail), '同じグループの選び直しで GET /peer-groups/<id> が増えた').toHaveLength(1);
      expect(text(detailPane())).toContain(GROUP_NAME.bousai);

      // 別のもの（人）を選ぶと1回増え、同じ人の選び直しでは増えない
      await selectFromList('sato');
      await findDetailName('sato');
      await settle(100);
      expect(api.callsOf(satoDetail), '人を選び替えた時の GET /peers/<id> の回数').toHaveLength(2);
      await selectFromList('sato');
      await settle(100);
      expect(api.callsOf(satoDetail), '同じ人の選び直しで GET /peers/<id> が増えた').toHaveLength(2);

      // 中心を変える（図は1回。詳細は残すので読み直さない。graph.md §4.1）
      fireEvent.click(await within(detailPane()).findByRole('button', { name: 'この人のつながりを見る' }));
      await waitForCenter('sato');
      await waitFor(() => expect(personNodes(latestCy()).length).toBe(NETWORK_SATO.nodes.length));
      await settle(100);
      expect(api.callsOf(PATH.network('sato')), '中心を変えた時の GET network の回数').toHaveLength(1);
      expect(api.callsOf(SELF_NETWORK).length, '中心を変えた時に自分の図を読んだ').toBe(selfNetworkAfterMount);
      expect(api.callsOf(satoDetail), '中心を変えた時に詳細を読み直した').toHaveLength(2);

      // 詳細が 503 → 「もう一度読み込む」（押した1回だけ）
      const kimuraDetail = PATH.detail('kimura');
      api.on(kimuraDetail, ERR.dbUnavailable());
      await selectFromList('kimura');
      await within(detailPane()).findByRole('button', { name: 'もう一度読み込む' });
      await settle(100);
      expect(api.callsOf(kimuraDetail), '503 になった GET /peers/<id> の回数').toHaveLength(1);
      api.on(kimuraDetail, json(200, DETAIL.kimura));
      fireEvent.click(within(detailPane()).getByRole('button', { name: 'もう一度読み込む' }));
      await findDetailName('kimura');
      await settle(100);
      expect(api.callsOf(kimuraDetail), '「もう一度読み込む」の GET /peers/<id> の回数').toHaveLength(2);
      expect(api.callsOf(PATH.network('sato')), '後から中心の図が増えた').toHaveLength(1);
      expect(api.callsOf(bousaiDetail), '後からグループの詳細が増えた').toHaveLength(1);
    });
  }

  it('PG-6: StrictMode で、ログイン済みで開いた時の最初の図の要求のうち、捨てた1回目の応答が後から（2回目より後に）届いても、図を書き換えない（PG-6-20）', async () => {
    const api = installLoggedIn();
    const first = deferred();
    let n = 0;
    api.on(SELF_NETWORK, () => {
      n += 1;
      return n === 1 ? first.promise : json(200, NETWORK_SELF);
    });
    draw(true);
    await waitForScreen('main');
    await waitForCenter('self');
    // 描いた時の読み込みは決まりのとおり1回か2回。図を待つ前に回数を見る（1回の作りでは、1回目を返すまで図が出ないため。
    // テスト設計レビュー C3 提案: 前は図を待ってから分けていたので、1回の作りはここに届かず時間切れで落ちていた）
    await waitFor(() => expect(n).toBeGreaterThanOrEqual(1));
    await settle(100);
    expect(n, '最初の図の要求が3回以上').toBeLessThanOrEqual(2);
    if (n === 1) {
      // StrictMode で effect が1回しか走らない作り（要求を重ねない作り）なら、1回目がそのまま使われるので、捨てる確かめは要らない
      await act(async () => {
        first.resolve(json(200, NETWORK_SELF));
      });
      await waitFor(() => expect(personNodes(latestCy()).length).toBe(NETWORK_SELF.nodes.length));
      return;
    }
    await waitFor(() => expect(personNodes(latestCy()).length).toBe(NETWORK_SELF.nodes.length));
    const cyBefore = latestCy();
    expect(cyBefore.getElementById(GROUP_ID.bousai).length).toBe(0);
    await act(async () => {
      first.resolve(json(200, NETWORK_SELF_GROUPS));
    });
    await settle(100);
    expect(latestCy().getElementById(GROUP_ID.bousai).length, '捨てた1回目の応答で図を書き換えた').toBe(0);
    expect(latestCy()).toBe(cyBefore);
  });
});
