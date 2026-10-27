// 作るの応答を待つ間に、利用者が別の表示へ移った時のテスト（コードレビュー C1 要修正2。PG-2-20・PG-2-22・PG-2-24・PG-4-25）
// PG-2-24 の ID はサイクル2 で足した（総合レビュー C1 要修正3。中身は変えていない）。PG-2-24 (4) の API_UNREACHABLE は App.group-create-unreachable.test.tsx
// 画面仕様: docs/design/ui/peer-group.md §2.6・§2.6.1（送信中に作るの表示を離れた時）・§2.9（下書き）・§4.5（作った直後のフォーカス）、
// detail-pane.md §0（フォーカス）・§2.1（表示の読み上げ）、graph.md §4.2（静かな取り直し）
//
// peer-group.md §2.6.1 の決定:
// (1) 送信中の「やめる」は aria-disabled="true" で押しても何もしない。応答が届いたら（成功・失敗とも）戻す
// (2) 送信中かどうかと届いた失敗は、作るの表示の外（下書きと同じ場所）に持つ。離れて開き直すと送信中の表示で開き、「作る」で POST しない
// (3) 届いた時に作るの表示なら今までどおり。ほかの表示なら、表示・選択・フォーカスを変えず、表示の読み上げで結果を伝える
//     （201 は下書きを捨て図を静かに取り直す。失敗は下書きと失敗の内容を残し、開き直すとエラー表示がありボタンを押せる）
import { act, cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ERR, deferred, json, stubMatchMedia } from './test/fake-api';
import {
  GROUP_CREATED,
  GROUP_ID,
  ID,
  INTERFACE_CATALOG,
  NETWORK_SELF_WITH_CREATED,
  PATH,
  PATH2,
  installLoggedIn,
  noticeList,
} from './test/fixtures';
import { latestCy, resetCreated, selectedIds } from './test/cy-registry';
import {
  alertsText,
  detailTitleText,
  findInterfaceBox,
  findNoticeButton,
  inviteDetails,
  nameInput,
  openCreate,
  openNotices,
  purposeInput,
  setValue,
  settle,
  submitButton,
  waitForDetailTitle,
} from './test/groups-screen';
import { detailPane, findDetailName, findPersonRow, openMain, selectFromList, text } from './test/screen';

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

const CREATED_NOTE = 'ピアグループを作りました';

/** POST /peer-groups の応答を止めておく偽の API。図の取り直しは作ったグループ入りの図を返す */
function install() {
  const api = installLoggedIn();
  api.on(PATH2.interfaces, json(200, INTERFACE_CATALOG));
  api.on(PATH2.notifications, json(200, noticeList([])));
  const pending = deferred();
  api.on(PATH2.createGroup, () => pending.promise);
  return { api, pending };
}

/** 作るの表示を開き、入力して「作る」を押す。POST が出たところで止まる（応答はまだ） */
async function submitAndHold(api: ReturnType<typeof install>['api']) {
  await openCreate();
  setValue(nameInput(), '新しい会');
  setValue(purposeInput(), '目的');
  fireEvent.click(await findInterfaceBox('地域を元気にしたい'));
  fireEvent.click(submitButton());
  await waitFor(() => expect(api.callsOf(PATH2.createGroup)).toHaveLength(1));
  await waitFor(() => expect(text(submitButton())).toBe('作っています…'));
}

/** 止めていた 201 を返し、図の取り直しまで流す */
async function release(pending: ReturnType<typeof install>['pending']) {
  await act(async () => {
    pending.resolve(json(201, GROUP_CREATED));
  });
  await settle();
}

/** 止めていた応答を失敗で返す */
async function releaseWith(pending: ReturnType<typeof install>['pending'], reply: Response | 'unreachable') {
  await act(async () => {
    pending.resolve(reply);
  });
  await settle();
}

/** 詳細のペインの表示の読み上げ（detail-pane.md §2.1 の visually-hidden の role="status"） */
function announceText(): string {
  const el = detailPane().querySelector('p.visually-hidden[role="status"]');
  if (!el) throw new Error('詳細のペインの表示の読み上げがありません');
  return text(el);
}

/** 作るの表示の「やめる」 */
function cancelButton(): HTMLElement {
  return within(detailPane()).getByRole('button', { name: 'やめる' });
}

/** 作ったグループの詳細になり、「仲間を誘う」の <summary> へフォーカスが移り、作ったグループが選択中であること */
async function expectCreatedDetail() {
  await waitForDetailTitle('ピアグループの詳細');
  expect(text(detailPane())).toContain(CREATED_NOTE);
  const summary = inviteDetails()?.querySelector('summary') ?? null;
  expect(summary).not.toBeNull();
  await waitFor(() => expect(document.activeElement).toBe(summary));
  await waitFor(() => expect(selectedIds(latestCy())).toEqual([GROUP_ID.created]));
}

const CREATED_ANNOUNCE = 'ピアグループ「新しい会」を作りました。図や一覧から選ぶと、詳細を見られます。';
const FAILED_ANNOUNCE =
  'ピアグループ「新しい会」を作れませんでした。もう一度「ピアグループを作る」を開いて、送り直してください。';
const FAILED_MESSAGE = 'データベースに接続できません';

describe('作るの応答を待つ間に別の表示へ移る（コードレビュー C1 要修正2）', () => {
  it('PG-2: 前提の確認 — 待つ間に何もしなければ、201 で作ったグループの詳細を出し、「仲間を誘う」の <summary> へフォーカスを移す（PG-2-20・PG-4-25）', async () => {
    const { api, pending } = install();
    await openMain();
    api.on(PATH.network('self'), json(200, NETWORK_SELF_WITH_CREATED));
    await submitAndHold(api);
    await release(pending);
    await expectCreatedDetail();
  });

  it('PG-2: 待つ間にヘッダーの「お知らせ」を開き「閉じる」にフォーカスがある → 201 が届いても、お知らせの表示のまま・フォーカスも「閉じる」のまま。作ったグループは選択中にしない。図は静かに取り直し、作ったことを表示の読み上げで伝える（peer-group.md §2.6.1。PG-2-20・PG-2-24 (2)）', async () => {
    const { api, pending } = install();
    await openMain();
    api.on(PATH.network('self'), json(200, NETWORK_SELF_WITH_CREATED));
    await submitAndHold(api);
    await openNotices();
    const close = within(detailPane()).getByRole('button', { name: '閉じる' });
    close.focus();
    expect(document.activeElement).toBe(close);

    await release(pending);

    expect(detailTitleText()).toBe('お知らせ');
    expect(text(detailPane())).not.toContain(CREATED_NOTE);
    expect(inviteDetails()).toBeNull();
    expect(document.activeElement).toBe(close);
    expect(close.isConnected).toBe(true);
    // 図は取り直す（作ったグループが図に入る）が、選択は変えない（お知らせを開く前は何も選んでいない）
    await waitFor(() => expect(api.callsOf(PATH.network('self'))).toHaveLength(2));
    await settle();
    expect(latestCy().getElementById(GROUP_ID.created).length).toBe(1);
    expect(selectedIds(latestCy())).toEqual([]);
    // 目に見える文は足さず、表示の読み上げで伝える（§2.6.1 (3)）
    expect(announceText()).toBe(CREATED_ANNOUNCE);
    expect(text(detailPane()).replace(announceText(), '')).not.toContain('作りました');
  });

  it('PG-2: お知らせへ移った後に 201 が届いたら、下書きは捨てる（もう一度「ピアグループを作る」を開くと名前・目的が空。peer-group.md §2.9 の「作るのに成功した時」）（PG-2-20）', async () => {
    const { api, pending } = install();
    await openMain();
    api.on(PATH.network('self'), json(200, NETWORK_SELF_WITH_CREATED));
    await submitAndHold(api);
    await openNotices();
    await release(pending);
    await openCreate();
    expect(nameInput().value).toBe('');
    expect(purposeInput().value).toBe('');
    // 作り直しの POST は出ていない
    expect(api.callsOf(PATH2.createGroup)).toHaveLength(1);
  });

  it('PG-2: 待つ間に一覧で佐藤 花子を選び、その行にフォーカスがある → 201 が届いても、佐藤 花子の詳細・選択・フォーカスのまま（作ったグループの詳細に替えない）。表示の読み上げは作ったことの文に置き換わる（peer-group.md §2.6.1。PG-2-20・PG-2-24 (2)）', async () => {
    const { api, pending } = install();
    await openMain();
    api.on(PATH.network('self'), json(200, NETWORK_SELF_WITH_CREATED));
    await submitAndHold(api);
    await selectFromList('sato');
    await findDetailName('sato');
    await waitFor(() => expect(selectedIds(latestCy())).toEqual([ID.sato]));
    const row = await findPersonRow('sato');
    row.focus();
    const focused = document.activeElement;
    expect(focused).toBe(row);

    await release(pending);

    expect(detailTitleText()).not.toBe('ピアグループの詳細');
    expect(text(detailPane())).not.toContain(CREATED_NOTE);
    expect(inviteDetails()).toBeNull();
    await findDetailName('sato');
    await waitFor(() => expect(api.callsOf(PATH.network('self'))).toHaveLength(2));
    await settle();
    expect(selectedIds(latestCy())).toEqual([ID.sato]);
    expect(document.activeElement).toBe(focused);
    expect(announceText()).toBe(CREATED_ANNOUNCE);
  });

  it('PG-2: 佐藤 花子を選んでから作るを開き「作る」を押す → 送信中の「やめる」は aria-disabled="true"（disabled 属性は持たない）で、押しても作るの表示のまま。201 が届くと作ったグループの詳細を出し、<summary> へフォーカス・作ったグループを選択中にする（peer-group.md §2.6.1 (1)。PG-2-20・PG-4-25・PG-2-24 (1)）', async () => {
    const { api, pending } = install();
    await openMain();
    await selectFromList('sato');
    await findDetailName('sato');
    api.on(PATH.network('self'), json(200, NETWORK_SELF_WITH_CREATED));
    await submitAndHold(api);
    expect(cancelButton().getAttribute('aria-disabled')).toBe('true');
    expect(cancelButton().hasAttribute('disabled')).toBe(false);
    fireEvent.click(cancelButton());
    await settle();
    expect(detailTitleText()).toBe('ピアグループを作る');
    expect(nameInput().value).toBe('新しい会');
    expect(text(submitButton())).toBe('作っています…');

    await release(pending);
    await expectCreatedDetail();
  });

  it('PG-2: 送信中の「やめる」は押せないが、失敗（503）が届いた後は押せるように戻り、押すと作るを開く前の佐藤 花子の詳細へ戻る（peer-group.md §2.6.1 (1)・§2.9。PG-2-22・PG-2-24 (1)）', async () => {
    const { api, pending } = install();
    await openMain();
    await selectFromList('sato');
    await findDetailName('sato');
    await submitAndHold(api);
    expect(cancelButton().getAttribute('aria-disabled')).toBe('true');

    await releaseWith(pending, ERR.dbUnavailable());

    await waitFor(() => expect(alertsText()).toContain(FAILED_MESSAGE));
    expect(detailTitleText()).toBe('ピアグループを作る');
    expect(cancelButton().getAttribute('aria-disabled')).not.toBe('true');
    expect(submitButton().getAttribute('aria-disabled')).not.toBe('true');
    fireEvent.click(cancelButton());
    await findDetailName('sato');
    expect(detailTitleText()).not.toBe('ピアグループを作る');
    expect(selectedIds(latestCy())).toEqual([ID.sato]);
  });

  it('PG-2: 送信中に「お知らせ」へ移り、もう一度「ピアグループを作る」を開くと「作っています…」で「作る」「やめる」とも aria-disabled="true"。「作る」を押しても POST /peer-groups は1回（前の送信の応答を待っている間。PG-2-22「送信中にもう一度送る操作をしても POST は1回」・peer-group.md §2.6.1 (2)）', async () => {
    const { api, pending } = install();
    await openMain();
    api.on(PATH.network('self'), json(200, NETWORK_SELF_WITH_CREATED));
    await submitAndHold(api);
    fireEvent.click(await findNoticeButton());
    await waitForDetailTitle('お知らせ');
    await openCreate();
    // 下書きは残っている（§2.9）が、送信中の表示のまま開く（§2.6.1 (2)）
    expect(nameInput().value).toBe('新しい会');
    expect(text(submitButton())).toBe('作っています…');
    expect(submitButton().getAttribute('aria-disabled')).toBe('true');
    expect(cancelButton().getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(submitButton());
    fireEvent.submit(submitButton().closest('form')!);
    await settle();
    expect(api.callsOf(PATH2.createGroup)).toHaveLength(1);
    await release(pending);
  });

  it('PG-2: 送信中に「お知らせ」へ移り、もう一度「ピアグループを作る」を開いたまま 201 が届く → 作るの表示のままだった時と同じく、作ったグループの詳細・<summary> へのフォーカス・作ったグループを選択中にする（PG-2-20・PG-4-25・peer-group.md §2.6.1 (2)）', async () => {
    const { api, pending } = install();
    await openMain();
    api.on(PATH.network('self'), json(200, NETWORK_SELF_WITH_CREATED));
    await submitAndHold(api);
    await openNotices();
    await openCreate();

    await release(pending);

    await expectCreatedDetail();
    expect(api.callsOf(PATH2.createGroup)).toHaveLength(1);
  });

  it('PG-2: 待つ間に「お知らせ」を開き「閉じる」にフォーカスがある → 503 が届いても、お知らせの表示・フォーカスのまま、表示の読み上げに作れなかった文が入る。もう一度「ピアグループを作る」を開くと、下書きと送信のエラー表示があり、「作る」「やめる」は押せ、「作る」で POST が2回目として出る（peer-group.md §2.6.1 (3)。PG-2-22・PG-2-24 (3)）', async () => {
    const { api, pending } = install();
    await openMain();
    await submitAndHold(api);
    await openNotices();
    const close = within(detailPane()).getByRole('button', { name: '閉じる' });
    close.focus();

    await releaseWith(pending, ERR.dbUnavailable());

    expect(detailTitleText()).toBe('お知らせ');
    expect(document.activeElement).toBe(close);
    expect(close.isConnected).toBe(true);
    expect(alertsText()).not.toContain(FAILED_MESSAGE);
    expect(selectedIds(latestCy())).toEqual([]);
    await waitFor(() => expect(announceText()).toBe(FAILED_ANNOUNCE));

    await openCreate();
    expect(nameInput().value).toBe('新しい会');
    expect(purposeInput().value).toBe('目的');
    expect((await findInterfaceBox('地域を元気にしたい')).checked).toBe(true);
    expect(alertsText()).toContain(FAILED_MESSAGE);
    expect(text(submitButton())).toBe('作る');
    expect(submitButton().getAttribute('aria-disabled')).not.toBe('true');
    expect(cancelButton().getAttribute('aria-disabled')).not.toBe('true');

    api.on(PATH2.createGroup, json(201, GROUP_CREATED));
    api.on(PATH.network('self'), json(200, NETWORK_SELF_WITH_CREATED));
    fireEvent.click(submitButton());
    await waitFor(() => expect(api.callsOf(PATH2.createGroup)).toHaveLength(2));
    await expectCreatedDetail();
  });
});
