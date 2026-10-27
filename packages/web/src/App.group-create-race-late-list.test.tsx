// 作るの応答を待つ間に表示を離れ、結果の応答の「後に」開いた表示の読み込みが終わる順のテスト（動作確認 C2 要修正1 の回帰テスト。PG-2-24 (2)〜(5)）
// 既存の App.group-create-race.test.tsx・App.group-create-unreachable.test.tsx は、お知らせの一覧が作るの応答より先に届く順だけを確かめていた。
// 実ブラウザでは DB を待つ間に開いたお知らせの一覧が 201 のすぐ後に届き、「作りました」の読み上げが
// 「お知らせを表示しました。未読は N件です。」で置き換わった（sprint-2-C2-check.md §7 要修正1）。
//
// 画面仕様: docs/design/ui/peer-group.md §2.6.1 (3)・(4)（サイクル3 で (4) を明記。受入条件 PG-2-24 (5)）
// - ほかの表示の時に結果が届いたら、詳細のペインの表示の読み上げ（role="status"）に結果の文を入れる
// - 置き換わるのは、利用者の操作で詳細のペインの表示が替わった時だけ（選ぶ・開く・閉じる・もう一度読み込む）
// - 結果の文が入る前に始まった読み込み（お知らせの一覧・選んだ人やグループの詳細）が後から「成功で」届いたら、
//   結果の文を残したまま、その後ろに届いた表示の文を続ける（区切りの文字は足さない）。失敗で届いた時は結果の文のまま
// - 今その詳細を出しているものを選び直した時は表示が替わらない（GET も呼ばない）ので、結果の文のまま
// サイクル2 の実装は「続けずに捨てる」ので、(5) の「続ける」の期待（このファイルの最初の describe）はサイクル3 開発の前は失敗する
import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react';
import { StrictMode, createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { ERR, deferred, json, stubMatchMedia } from './test/fake-api';
import {
  DETAIL,
  GROUP_BOUSAI,
  GROUP_CREATED,
  GROUP_ID,
  GROUP_NAME,
  ID,
  INTERFACE_CATALOG,
  NAME,
  NETWORK_SELF_GROUPS,
  NETWORK_SELF_WITH_CREATED,
  PATH,
  PATH2,
  installLoggedIn,
  invitationNotice,
  noticeList,
} from './test/fixtures';
import { latestCy, resetCreated, selectedIds } from './test/cy-registry';
import {
  detailTitleText,
  findDetailHeading,
  findInterfaceBox,
  findNoticeButton,
  nameInput,
  openCreate,
  purposeInput,
  selectGroupFromList,
  setValue,
  settle,
  submitButton,
  waitForDetailTitle,
} from './test/groups-screen';
import {
  detailPane,
  findDetailName,
  openMain,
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

const CREATED_ANNOUNCE = 'ピアグループ「新しい会」を作りました。図や一覧から選ぶと、詳細を見られます。';
const FAILED_ANNOUNCE =
  'ピアグループ「新しい会」を作れませんでした。もう一度「ピアグループを作る」を開いて、送り直してください。';
const UNKNOWN_ANNOUNCE =
  'ピアグループ「新しい会」を作れたかどうかを確かめられませんでした。「ピアグループを作る」を開くと、確かめ方が出ています。';
/** 実ブラウザで「作りました」を置き換えた文（未読は返事待ちの誘い1件。返事待ちの誘いは自動で既読にしないので既読の要求は出ない） */
const NOTICES_SHOWN_ANNOUNCE = 'お知らせを表示しました。未読は 1件です。';
const SATO_SHOWN_ANNOUNCE = `${NAME.sato}さんの詳細を表示しました`;
const BOUSAI_SHOWN_ANNOUNCE = `ピアグループ「${GROUP_NAME.bousai}」の詳細を表示しました`;
const NOTICES = noticeList([invitationNotice(1, 'lab', 'sato', 'pending', false)]);

/** POST /peer-groups の応答を止めておく偽の API */
function install() {
  const api = installLoggedIn();
  api.on(PATH2.interfaces, json(200, INTERFACE_CATALOG));
  api.on(PATH2.notifications, json(200, NOTICES));
  api.on(PATH.network('self'), json(200, NETWORK_SELF_WITH_CREATED));
  const pending = deferred();
  api.on(PATH2.createGroup, () => pending.promise);
  return { api, pending };
}

type Api = ReturnType<typeof install>['api'];

/** 作るの表示を開き、入力して「作る」を押す。POST が出たところで止まる */
async function submitAndHold(api: Api) {
  await openCreate();
  setValue(nameInput(), '新しい会');
  setValue(purposeInput(), '目的');
  fireEvent.click(await findInterfaceBox('地域を元気にしたい'));
  fireEvent.click(submitButton());
  await waitFor(() => expect(api.callsOf(PATH2.createGroup)).toHaveLength(1));
  await waitFor(() => expect(text(submitButton())).toBe('作っています…'));
}

/**
 * お知らせの一覧の応答を止めてから、ヘッダーの「お知らせ」を押す（一覧はまだ届かない）。
 * 「閉じる」にフォーカスを置く。戻り値で一覧を後から返す
 */
async function openNoticesWithListHeld(api: Api) {
  const list = deferred();
  api.on(PATH2.notifications, () => list.promise);
  const before = api.callsOf(PATH2.notifications).length;
  fireEvent.click(await findNoticeButton());
  await waitForDetailTitle('お知らせ');
  await waitFor(() => expect(api.callsOf(PATH2.notifications).length).toBeGreaterThan(before));
  const close = within(detailPane()).getByRole('button', { name: '閉じる' });
  close.focus();
  return { list, close };
}

/** 止めていた応答を返して、続く要求（図の取り直しなど）まで流す */
async function resolveAndSettle(d: ReturnType<typeof deferred>, reply: Response | 'unreachable') {
  await act(async () => {
    d.resolve(reply);
  });
  await settle();
}

/** 詳細のペインの表示の読み上げ（detail-pane.md §2.1 の visually-hidden の role="status"） */
function announceText(): string {
  const el = detailPane().querySelector('p.visually-hidden[role="status"]');
  if (!el) throw new Error('詳細のペインの表示の読み上げがありません');
  return text(el);
}

/** 一覧が描かれた（誘いの項目が出た）ことを待つ */
async function waitForNoticeList() {
  await waitFor(() => expect(text(detailPane())).toContain('まちの実証実験ラボ'));
}

describe('作るの結果が届いた「後に」、それより前に始まった読み込みが成功で届く → 結果の文の後ろに続ける（peer-group.md §2.6.1 (4)。PG-2-24 (5)）', () => {
  it('PG-2: (2)(5) 待つ間にお知らせを開く（一覧はまだ届かない）→ 201 → その後に一覧が届く → 読み上げは「作りました」の後ろに「お知らせを表示しました。未読は 1件です。」が続く（「作りました」は消えない）。表示・フォーカスはお知らせの「閉じる」のまま、図は取り直す（PG-2-24）', async () => {
    const { api, pending } = install();
    await openMain();
    await submitAndHold(api);
    const { list, close } = await openNoticesWithListHeld(api);

    await resolveAndSettle(pending, json(201, GROUP_CREATED));
    await waitFor(() => expect(announceText()).toBe(CREATED_ANNOUNCE));

    await resolveAndSettle(list, json(200, NOTICES));
    await waitForNoticeList();
    await settle();

    expect(announceText()).toBe(`${CREATED_ANNOUNCE}${NOTICES_SHOWN_ANNOUNCE}`);
    expect(detailTitleText()).toBe('お知らせ');
    expect(document.activeElement).toBe(close);
    expect(api.callsOf(PATH.network('self'))).toHaveLength(2);
    expect(selectedIds(latestCy())).toEqual([]);
  });

  // テスト設計レビュー C3 提案: お知らせの一覧は描いた時の effect で読むので、本番（StrictMode）では要求が2回出て1回目は捨てる。
  // 「始めた時点の結果の回数」を持つ場所を分割で変える時（片付けで数え直すなど）に、続けずに置き換える誤りを見つける
  it('PG-2: (2)(5) StrictMode（本番と同じ）で、待つ間にお知らせを開く（一覧はまだ届かない）→ 201 → その後に一覧が届く → 読み上げは「作りました」の後ろに「お知らせを表示しました。未読は 1件です。」が続く（PG-2-24）', async () => {
    const { api, pending } = install();
    render(createElement(StrictMode, null, createElement(App)));
    await waitForScreen('main');
    await waitForCenter('self');
    await submitAndHold(api);
    const { list, close } = await openNoticesWithListHeld(api);
    await settle(100);

    await resolveAndSettle(pending, json(201, GROUP_CREATED));
    await waitFor(() => expect(announceText()).toBe(CREATED_ANNOUNCE));

    await resolveAndSettle(list, json(200, NOTICES));
    await waitForNoticeList();
    await settle();

    expect(announceText()).toBe(`${CREATED_ANNOUNCE}${NOTICES_SHOWN_ANNOUNCE}`);
    expect(detailTitleText()).toBe('お知らせ');
    expect(document.activeElement).toBe(close);
  });

  it('PG-2: (3)(5) 待つ間にお知らせを開く（一覧はまだ届かない）→ 503 → その後に一覧が届く → 読み上げは「作れませんでした」の後ろにお知らせの文が続く。表示・フォーカスはお知らせの「閉じる」のまま（PG-2-24）', async () => {
    const { api, pending } = install();
    await openMain();
    await submitAndHold(api);
    const { list, close } = await openNoticesWithListHeld(api);

    await resolveAndSettle(pending, ERR.dbUnavailable());
    await waitFor(() => expect(announceText()).toBe(FAILED_ANNOUNCE));

    await resolveAndSettle(list, json(200, NOTICES));
    await waitForNoticeList();
    await settle();

    expect(announceText()).toBe(`${FAILED_ANNOUNCE}${NOTICES_SHOWN_ANNOUNCE}`);
    expect(detailTitleText()).toBe('お知らせ');
    expect(document.activeElement).toBe(close);
  });

  it('PG-2: (4)(5) 待つ間にお知らせを開く（一覧はまだ届かない）→ API_UNREACHABLE → その後に一覧が届く → 読み上げは「作れたかどうかを確かめられませんでした」の後ろにお知らせの文が続く。表示・フォーカスはお知らせの「閉じる」のまま、図は取り直さない（PG-2-24）', async () => {
    const { api, pending } = install();
    await openMain();
    await submitAndHold(api);
    const { list, close } = await openNoticesWithListHeld(api);

    await resolveAndSettle(pending, 'unreachable');
    await waitFor(() => expect(announceText()).toBe(UNKNOWN_ANNOUNCE));

    await resolveAndSettle(list, json(200, NOTICES));
    await waitForNoticeList();
    await settle();

    expect(announceText()).toBe(`${UNKNOWN_ANNOUNCE}${NOTICES_SHOWN_ANNOUNCE}`);
    expect(detailTitleText()).toBe('お知らせ');
    expect(document.activeElement).toBe(close);
    expect(api.callsOf(PATH.network('self'))).toHaveLength(1);
  });

  it('PG-2: (2)(5) 待つ間に一覧で佐藤 花子を選ぶ（詳細はまだ届かない）→ 201 → その後に佐藤 花子の詳細が届く → 詳細が出て、読み上げは「作りました」の後ろに「佐藤 花子さんの詳細を表示しました」が続く（PG-2-24）', async () => {
    const { api, pending } = install();
    await openMain();
    await submitAndHold(api);
    const detail = deferred();
    api.on(PATH.detail('sato'), () => detail.promise);
    await selectFromList('sato');
    await waitFor(() => expect(api.callsOf(PATH.detail('sato')).length).toBeGreaterThan(0));

    await resolveAndSettle(pending, json(201, GROUP_CREATED));
    await waitFor(() => expect(announceText()).toBe(CREATED_ANNOUNCE));

    await resolveAndSettle(detail, json(200, DETAIL.sato));
    await findDetailName('sato');
    await settle();

    expect(announceText()).toBe(`${CREATED_ANNOUNCE}${SATO_SHOWN_ANNOUNCE}`);
    expect(selectedIds(latestCy())).toEqual([ID.sato]);
  });

  // デザインレビュー C3 要修正1: 続ける処理をピアの分岐だけに入れた実装を見つける
  it('PG-2: (2)(5) 待つ間に一覧でピアグループ「防災テックの会」を選ぶ（詳細はまだ届かない）→ 201 → その後にグループの詳細が届く → 詳細が出て、読み上げは「作りました」の後ろに「ピアグループ「防災テックの会」の詳細を表示しました」が続く（PG-2-24）', async () => {
    const { api, pending } = install();
    api.on(PATH.network('self'), json(200, NETWORK_SELF_GROUPS));
    await openMain();
    await submitAndHold(api);
    const detail = deferred();
    api.on(PATH2.group(GROUP_ID.bousai), () => detail.promise);
    await selectGroupFromList(GROUP_NAME.bousai);
    await waitFor(() => expect(api.callsOf(PATH2.group(GROUP_ID.bousai)).length).toBeGreaterThan(0));

    await resolveAndSettle(pending, json(201, GROUP_CREATED));
    await waitFor(() => expect(announceText()).toBe(CREATED_ANNOUNCE));

    await resolveAndSettle(detail, json(200, GROUP_BOUSAI));
    await findDetailHeading(GROUP_NAME.bousai);
    await settle();

    expect(announceText()).toBe(`${CREATED_ANNOUNCE}${BOUSAI_SHOWN_ANNOUNCE}`);
    expect(detailTitleText()).toBe('ピアグループの詳細');
  });
});

describe('それより前に始まった読み込みが失敗で届いた時は続けない（peer-group.md §2.6.1 (4)。PG-2-24 (5)）', () => {
  it('PG-2: (2)(5) 待つ間にお知らせを開く（一覧はまだ届かない）→ 201 → その後に一覧が 503 で届く → 一覧のエラー表示が出て、読み上げは「作りました」だけのまま（PG-2-24）', async () => {
    const { api, pending } = install();
    await openMain();
    await submitAndHold(api);
    const { list } = await openNoticesWithListHeld(api);

    await resolveAndSettle(pending, json(201, GROUP_CREATED));
    await waitFor(() => expect(announceText()).toBe(CREATED_ANNOUNCE));

    await resolveAndSettle(list, ERR.dbUnavailable());
    await waitFor(() => expect(text(detailPane())).toContain('データベースに接続できません'));
    await settle();

    expect(announceText()).toBe(CREATED_ANNOUNCE);
  });

  it('PG-2: (2)(5) 待つ間に一覧で佐藤 花子を選ぶ（詳細はまだ届かない）→ 201 → その後に詳細が 503 で届く → 詳細のエラー表示が出て、読み上げは「作りました」だけのまま（PG-2-24）', async () => {
    const { api, pending } = install();
    await openMain();
    await submitAndHold(api);
    const detail = deferred();
    api.on(PATH.detail('sato'), () => detail.promise);
    await selectFromList('sato');
    await waitFor(() => expect(api.callsOf(PATH.detail('sato')).length).toBeGreaterThan(0));

    await resolveAndSettle(pending, json(201, GROUP_CREATED));
    await waitFor(() => expect(announceText()).toBe(CREATED_ANNOUNCE));

    await resolveAndSettle(detail, ERR.dbUnavailable());
    await waitFor(() => expect(text(detailPane())).toContain('データベースに接続できません'));
    await settle();

    expect(announceText()).toBe(CREATED_ANNOUNCE);
  });
});

describe('結果の読み上げの後に、利用者が選ぶ・開く・閉じる・もう一度読み込むと置き換わる（peer-group.md §2.6.1 (4)。直しすぎの防止）', () => {
  /** 上の (2) の順で、結果の文（とそれに続いた一覧の文）が入った状態まで進める */
  async function reachCreatedAnnounceWithLateList() {
    const { api, pending } = install();
    await openMain();
    await submitAndHold(api);
    const { list } = await openNoticesWithListHeld(api);
    await resolveAndSettle(pending, json(201, GROUP_CREATED));
    await resolveAndSettle(list, json(200, NOTICES));
    await waitForNoticeList();
    await settle();
    // 一覧の応答は以後すぐ返す
    api.on(PATH2.notifications, json(200, NOTICES));
    return api;
  }

  it('PG-2: (2)(5) 「作りました」の後にヘッダーの「お知らせ」を押して開き直す → 読み上げは「お知らせを表示しました。未読は 1件です。」だけに置き換わる（PG-2-24）', async () => {
    await reachCreatedAnnounceWithLateList();
    fireEvent.click(await findNoticeButton());
    await waitForDetailTitle('お知らせ');
    await waitFor(() => expect(announceText()).toBe(NOTICES_SHOWN_ANNOUNCE));
  });

  it('PG-2: (2)(5) 「作りました」の後に一覧で佐藤 花子を選ぶ → 読み上げは佐藤 花子の詳細の文だけに置き換わる（PG-2-24）', async () => {
    await reachCreatedAnnounceWithLateList();
    await selectFromList('sato');
    await findDetailName('sato');
    await waitFor(() => expect(announceText()).toBe(SATO_SHOWN_ANNOUNCE));
  });

  it('PG-2: (2)(5) 「作りました」の後にお知らせの「閉じる」を押す → 読み上げから結果の文が消える（何も選んでいないので空）（PG-2-24）', async () => {
    await reachCreatedAnnounceWithLateList();
    fireEvent.click(within(detailPane()).getByRole('button', { name: '閉じる' }));
    await waitFor(() => expect(detailTitleText()).not.toBe('お知らせ'));
    await settle();
    expect(announceText()).not.toContain(CREATED_ANNOUNCE);
    expect(announceText()).toBe('');
  });

  // peer-group.md §2.6.1 (4) の表「もう一度読み込む」（総合レビュー C2 要修正1 (a)。サイクル2 の実装のまま）
  it('PG-2: (2)(5) 待つ間にお知らせを開く → 一覧が 503 → 201（「作りました」が入る）→ お知らせの「もう一度読み込む」→ 押した時に読み上げが空になる → 一覧が届くと「お知らせを表示しました。未読は 1件です。」（PG-2-24）', async () => {
    const { api, pending } = install();
    await openMain();
    await submitAndHold(api);
    const { list } = await openNoticesWithListHeld(api);
    await resolveAndSettle(list, ERR.dbUnavailable());
    await waitFor(() => expect(text(detailPane())).toContain('データベースに接続できません'));

    await resolveAndSettle(pending, json(201, GROUP_CREATED));
    await waitFor(() => expect(announceText()).toBe(CREATED_ANNOUNCE));

    const again = deferred();
    api.on(PATH2.notifications, () => again.promise);
    const before = api.callsOf(PATH2.notifications).length;
    fireEvent.click(within(detailPane()).getByRole('button', { name: 'もう一度読み込む' }));
    await waitFor(() => expect(api.callsOf(PATH2.notifications).length).toBeGreaterThan(before));
    expect(announceText()).toBe('');

    await resolveAndSettle(again, json(200, NOTICES));
    await waitForNoticeList();
    await waitFor(() => expect(announceText()).toBe(NOTICES_SHOWN_ANNOUNCE));
  });

  // テスト設計レビュー C3 提案（§2.6.1 (4) の表のうち、テストの無かった操作）。「続ける」を「結果の文が残っていれば、次に届いた成功の文を続ける」
  // 形で作ると、詳細の「もう一度読み込む」の後に結果の文の後ろへ詳細の文が続いてしまう（お知らせの「もう一度読み込む」とは消し方が別）
  it('PG-2: (2)(5) 待つ間に佐藤 花子を選ぶ → 201（「作りました」が入る）→ 詳細が 503 → 詳細の「もう一度読み込む」→ 押した時に読み上げが空になる → 届くと「佐藤 花子さんの詳細を表示しました」だけ（PG-2-24）', async () => {
    const { api, pending } = install();
    await openMain();
    await submitAndHold(api);
    const detail = deferred();
    api.on(PATH.detail('sato'), () => detail.promise);
    await selectFromList('sato');
    await waitFor(() => expect(api.callsOf(PATH.detail('sato')).length).toBeGreaterThan(0));
    await resolveAndSettle(pending, json(201, GROUP_CREATED));
    await waitFor(() => expect(announceText()).toBe(CREATED_ANNOUNCE));
    await resolveAndSettle(detail, ERR.dbUnavailable());
    await waitFor(() => expect(text(detailPane())).toContain('データベースに接続できません'));
    expect(announceText()).toBe(CREATED_ANNOUNCE);

    const again = deferred();
    api.on(PATH.detail('sato'), () => again.promise);
    const before = api.callsOf(PATH.detail('sato')).length;
    fireEvent.click(within(detailPane()).getByRole('button', { name: 'もう一度読み込む' }));
    await waitFor(() => expect(api.callsOf(PATH.detail('sato')).length).toBeGreaterThan(before));
    expect(announceText()).toBe('');

    await resolveAndSettle(again, json(200, DETAIL.sato));
    await findDetailName('sato');
    await settle();
    expect(announceText()).toBe(SATO_SHOWN_ANNOUNCE);
  });

  it('PG-2: (2)(5) 「作りました」の後にヘッダーの「ピアグループを作る」を開く → 読み上げから結果の文が消える（作るの表示は読み上げの文を持たないので空）（PG-2-24）', async () => {
    await reachCreatedAnnounceWithLateList();
    await openCreate();
    await findInterfaceBox('地域を元気にしたい');
    await settle();
    expect(announceText()).not.toContain(CREATED_ANNOUNCE);
    expect(announceText()).toBe('');
  });

  it('PG-2: (2)(5) 待つ間に佐藤 花子を選ぶ → 201 → 詳細が届く（「作りました」に詳細の文が続く）→ 詳細の共通の知人の「鈴木 一郎」を押す → 読み上げは鈴木 一郎の詳細の文だけに置き換わる（PG-2-24）', async () => {
    const { api, pending } = install();
    await openMain();
    await submitAndHold(api);
    const detail = deferred();
    api.on(PATH.detail('sato'), () => detail.promise);
    await selectFromList('sato');
    await waitFor(() => expect(api.callsOf(PATH.detail('sato')).length).toBeGreaterThan(0));
    await resolveAndSettle(pending, json(201, GROUP_CREATED));
    await waitFor(() => expect(announceText()).toBe(CREATED_ANNOUNCE));
    await resolveAndSettle(detail, json(200, DETAIL.sato));
    await findDetailName('sato');
    await settle();

    fireEvent.click(within(detailPane()).getByRole('button', { name: NAME.suzuki }));
    await findDetailName('suzuki');
    await waitFor(() => expect(announceText()).toBe(`${NAME.suzuki}さんの詳細を表示しました`));
  });
});

describe('今その詳細を出しているものを選び直す → 結果の文のまま、GET も呼ばない（peer-group.md §2.6.1 (4)。PG-2-24 (5)）', () => {
  it('PG-2: (2)(5) 待つ間に佐藤 花子を選び詳細が出る → 201（「作りました」が入る）→ 一覧で佐藤 花子を選び直す → 読み上げは「作りました」のまま、GET /peers/<佐藤 花子> は増えない（PG-2-24）', async () => {
    const { api, pending } = install();
    await openMain();
    await submitAndHold(api);
    await selectFromList('sato');
    await findDetailName('sato');
    await resolveAndSettle(pending, json(201, GROUP_CREATED));
    await waitFor(() => expect(announceText()).toBe(CREATED_ANNOUNCE));
    const detailCalls = api.callsOf(PATH.detail('sato')).length;

    await selectFromList('sato');
    await settle(50);

    expect(announceText()).toBe(CREATED_ANNOUNCE);
    expect(api.callsOf(PATH.detail('sato'))).toHaveLength(detailCalls);
    expect(selectedIds(latestCy())).toEqual([ID.sato]);
  });

  it('PG-2: (2)(5) 待つ間にピアグループ「防災テックの会」を選び詳細が出る → 201（「作りました」が入る）→ 一覧で同じグループを選び直す → 読み上げは「作りました」のまま、GET /peer-groups/<id> は増えない（PG-2-24）', async () => {
    const { api, pending } = install();
    api.on(PATH.network('self'), json(200, NETWORK_SELF_GROUPS));
    api.on(PATH2.group(GROUP_ID.bousai), json(200, GROUP_BOUSAI));
    await openMain();
    await submitAndHold(api);
    await selectGroupFromList(GROUP_NAME.bousai);
    await findDetailHeading(GROUP_NAME.bousai);
    await resolveAndSettle(pending, json(201, GROUP_CREATED));
    await waitFor(() => expect(announceText()).toBe(CREATED_ANNOUNCE));
    const groupCalls = api.callsOf(PATH2.group(GROUP_ID.bousai)).length;

    await selectGroupFromList(GROUP_NAME.bousai);
    await settle(50);

    expect(announceText()).toBe(CREATED_ANNOUNCE);
    expect(api.callsOf(PATH2.group(GROUP_ID.bousai))).toHaveLength(groupCalls);
  });
});
