// お知らせの画面のテスト。受入条件 PG-3-20〜PG-3-24・PG-4-22〜PG-4-24
// 画面仕様: docs/design/ui/notifications.md、app-shell.md §5.1（ヘッダーの「お知らせ」と件数のバッジ）、graph.md §4.2（静かな取り直し）
import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { ERR, UNREACHABLE_MESSAGE, apiError, deferred, json, stubMatchMedia } from './test/fake-api';
import {
  GROUP_ID,
  GROUP_NAME,
  ID,
  INVITATION_ID,
  ME,
  NAME,
  NETWORK_SELF_WITH_CREATED,
  PATH,
  PATH2,
  THIS_YEAR_JST,
  createdNotice,
  groupDetail,
  installLoggedIn,
  invitationBody,
  invitationNotice,
  noticeId,
  noticeList,
  type NoticeFixture,
} from './test/fixtures';
import { latestCy, resetCreated } from './test/cy-registry';
import {
  badgeText,
  findNoticeButton,
  header,
  noticeItems,
  noticeOf,
  openNotices,
  settle,
  waitForDetailTitle,
} from './test/groups-screen';
import { detailPane, graphStatus, openMain, text, waitForScreen } from './test/screen';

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

/** ログイン済み・未読 unread 件・お知らせの一覧 list の偽の API */
function install(unread: number, list: NoticeFixture[]) {
  const api = installLoggedIn();
  api.on(PATH.me, json(200, { ...ME, unreadNotificationCount: unread }));
  api.on(PATH2.notifications, json(200, noticeList(list)));
  api.on(PATH2.read, (call) => {
    const ids = (call.body as { ids: string[] }).ids;
    const left = list.filter((n) => !n.read && !ids.includes(n.id)).length;
    return json(200, { unreadCount: left });
  });
  return api;
}

/** 返事待ちの誘い（まちの実証実験ラボ・原田 颯太 の代わりに 木村 五郎）と作成のお知らせ2件 */
function mixedList(): NoticeFixture[] {
  return [
    invitationNotice(1, 'lab', 'kimura', 'pending', false),
    createdNotice(2, 'kodomo', 'sato', false),
    createdNotice(3, 'bousai', 'suzuki', true, `${THIS_YEAR_JST - 1}-01-02T00:00:00.000Z`),
  ];
}

describe('未読の件数（PG-3-20）', () => {
  it('PG-3: GET /me の unreadNotificationCount が 3 → ヘッダーの「お知らせ」に数字 3 が見え、読み上げの名前でも「未読 3件」が分かる（PG-3-20）', async () => {
    install(3, []);
    await openMain();
    const btn = await findNoticeButton();
    await waitFor(() => expect(badgeText()).toBe('3'));
    expect(btn.textContent?.replace(/\s+/g, '')).toContain('未読3件');
    // 件数のバッジ自体は読み上げから隠し、隠した文で件数を読ませる（app-shell.md §5.1）
    expect(header().querySelector('.count-badge')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('PG-3: 0件の時はバッジも「未読」の文も出さず、ボタンの名前は「お知らせ」だけ（PG-3-20）', async () => {
    install(0, []);
    await openMain();
    const btn = await findNoticeButton();
    expect(badgeText()).toBeNull();
    expect(text(btn)).toBe('お知らせ');
  });

  it('PG-3: 100件以上はバッジが「99+」、読み上げは実際の件数（未読 120件）（PG-3-20）', async () => {
    install(120, []);
    await openMain();
    const btn = await findNoticeButton();
    await waitFor(() => expect(badgeText()).toBe('99+'));
    expect(btn.textContent?.replace(/\s+/g, '')).toContain('未読120件');
  });

  it('PG-3: ログインの応答（POST /session）の件数でも出る（PG-3-20）', async () => {
    const api = install(0, []);
    api.on(PATH.me, json(401, { code: 'UNAUTHENTICATED', message: 'ログインしてください' }));
    api.on(PATH.login, json(200, { ...ME, unreadNotificationCount: 2 }));
    render(<App />);
    await waitForScreen('login');
    fireEvent.click(await within(document.body).findByRole('button', { name: new RegExp(`^${NAME.self}`) }));
    await waitForScreen('main');
    await waitFor(() => expect(badgeText()).toBe('2'));
  });
});

describe('お知らせの一覧（PG-3-21）', () => {
  it('PG-3: 「お知らせ」を押す → GET /notifications を呼び、見出しが「お知らせ」になり、フォーカスが見出しへ。新しい順（応答の順）に項目が並ぶ（PG-3-21）', async () => {
    const api = install(2, mixedList());
    await openMain();
    await openNotices();
    expect(document.activeElement?.id).toBe('detail-title');
    await waitFor(() => expect(api.callsOf(PATH2.notifications)).toHaveLength(1));
    await waitFor(() => expect(noticeItems()).toHaveLength(3));
    expect(noticeItems().map((li) => text(li))).toEqual([
      expect.stringContaining(GROUP_NAME.lab),
      expect.stringContaining(GROUP_NAME.kodomo),
      expect.stringContaining(GROUP_NAME.bousai),
    ]);
  });

  it('PG-3: 種類が分かる文言（新しいピアグループ／誘い）・グループの名前・きっかけの人の名前・日時（日本時間）が出る（PG-3-21）', async () => {
    install(2, mixedList());
    await openMain();
    await openNotices();
    await waitFor(() => expect(noticeItems()).toHaveLength(3));
    const inv = noticeOf(GROUP_NAME.lab);
    expect(text(inv)).toContain('誘い');
    expect(text(inv)).toContain(`${NAME.kimura}さんが、あなたをピアグループ「${GROUP_NAME.lab}」に誘っています。`);
    const created = noticeOf(GROUP_NAME.kodomo);
    expect(text(created)).toContain('新しいピアグループ');
    expect(text(created)).toContain(`${NAME.sato}さんが、ピアグループ「${GROUP_NAME.kodomo}」を作りました。`);
    // 日時は <time datetime> に入れ、日本時間で「10月26日 18:30」（作成のお知らせの例の日時）
    const time = created.querySelector('time');
    expect(time?.getAttribute('datetime')).toBe(mixedList()[1]!.createdAt);
    expect(text(time)).toBe('10月26日 18:30');
    // 去年以前の日時は年を付ける
    expect(text(noticeOf(GROUP_NAME.bousai).querySelector('time'))).toBe(`${THIS_YEAR_JST - 1}年1月2日 9:00`);
  });

  it('PG-3: 未読と既読は色だけでなく文字（「未読」の印）でも区別できる（PG-3-21）', async () => {
    install(2, mixedList());
    await openMain();
    await openNotices();
    await waitFor(() => expect(noticeItems()).toHaveLength(3));
    expect(text(noticeOf(GROUP_NAME.kodomo))).toContain('未読');
    expect(text(noticeOf(GROUP_NAME.bousai))).not.toContain('未読');
    expect(text(noticeOf(GROUP_NAME.lab))).toContain('返事待ち');
  });

  it('PG-3: グループの名前の「「◯◯」を見る」を押す → グループの詳細（GET /peer-groups/<id>）を開き、フォーカスは見出しへ（PG-3-21・PG-5-20）', async () => {
    const api = install(2, mixedList());
    const kodomo = groupDetail('kodomo', ['sato'], { isMember: false, similarity: 0 });
    api.on(PATH2.group(GROUP_ID.kodomo), json(200, kodomo));
    await openMain();
    await openNotices();
    await waitFor(() => expect(noticeItems()).toHaveLength(3));
    fireEvent.click(
      within(noticeOf(GROUP_NAME.kodomo)).getByRole('button', { name: `「${GROUP_NAME.kodomo}」を見る` }),
    );
    await waitForDetailTitle('ピアグループの詳細');
    await waitFor(() => expect(api.callsOf(PATH2.group(GROUP_ID.kodomo))).toHaveLength(1));
    await within(detailPane()).findByRole('heading', { level: 3, name: new RegExp(GROUP_NAME.kodomo) });
    expect(document.activeElement?.id).toBe('detail-title');
  });

  it('PG-3: お知らせが0件なら「お知らせはまだありません。」（PG-3-21）', async () => {
    install(0, []);
    await openMain();
    await openNotices();
    await within(detailPane()).findByText('お知らせはまだありません。');
    expect(noticeItems()).toHaveLength(0);
  });

  it('PG-3: 「閉じる」でお知らせを開く前の表示に戻り、フォーカスは見出しへ（notifications.md §2.1）（PG-3-21）', async () => {
    install(0, []);
    await openMain();
    await openNotices();
    fireEvent.click(within(detailPane()).getByRole('button', { name: '閉じる' }));
    await waitForDetailTitle('詳細');
    expect(document.activeElement?.id).toBe('detail-title');
  });
});

describe('既読の付け方（PG-3-22）', () => {
  it('PG-3: 表示した直後に、未読のうち返事待ちの誘い以外の id で POST /notifications/read を1回呼び、件数は応答の unreadCount になる（PG-3-22）', async () => {
    const api = install(2, mixedList());
    // 応答の値を手元の数え直し（2 − 1 = 1）と違う値にする。ほかのブラウザで誘われて増えた分も応答の値で反映する（notifications.md §3.3）
    api.on(PATH2.read, json(200, { unreadCount: 5 }));
    await openMain();
    await waitFor(() => expect(badgeText()).toBe('2'));
    await openNotices();
    await waitFor(() => expect(api.callsOf(PATH2.read)).toHaveLength(1));
    expect(api.callsOf(PATH2.read)[0]!.body).toEqual({ ids: [noticeId(2)] });
    await waitFor(() => expect(badgeText()).toBe('5'));
    // その表示の間は「未読」の印を残す（notifications.md §3.2）
    expect(text(noticeOf(GROUP_NAME.kodomo))).toContain('未読');
  });

  it('PG-3: 既読にするものが0件（既読と返事待ちの誘いだけ）なら呼ばない（PG-3-22）', async () => {
    const api = install(1, [
      invitationNotice(1, 'lab', 'kimura', 'pending', false),
      createdNotice(2, 'kodomo', 'sato', true),
    ]);
    await openMain();
    await openNotices();
    await waitFor(() => expect(noticeItems()).toHaveLength(2));
    await settle(50);
    expect(api.callsOf(PATH2.read)).toHaveLength(0);
  });

  it('PG-3: 既読にするものが100件なら1回（100件）（PG-3-22）', async () => {
    const list = Array.from({ length: 100 }, (_, i) => createdNotice(i + 1, 'kodomo', 'sato', false));
    const api = install(100, list);
    await openMain();
    await openNotices();
    await waitFor(() => expect(api.callsOf(PATH2.read)).toHaveLength(1));
    await settle(50);
    expect(api.callsOf(PATH2.read)).toHaveLength(1);
    expect((api.callsOf(PATH2.read)[0]!.body as { ids: string[] }).ids).toEqual(list.map((n) => n.id));
    await waitFor(() => expect(badgeText()).toBeNull());
  });

  it('PG-3: 101件なら2回（1回目100件・2回目1件）で、2回目は1回目の応答を待ってから送る。件数は最後の応答（PG-3-22）', async () => {
    const list = Array.from({ length: 101 }, (_, i) => createdNotice(i + 1, 'kodomo', 'sato', false));
    const api = install(101, list);
    const first = deferred();
    let n = 0;
    // 最後の応答の unreadCount を、手元の数え直し（101 − 101 = 0）と違う 3 にする（ほかのブラウザで誘われて増えた想定）
    api.on(PATH2.read, () => {
      n += 1;
      if (n === 1) return first.promise;
      return json(200, { unreadCount: 3 });
    });
    await openMain();
    await openNotices();
    await waitFor(() => expect(api.callsOf(PATH2.read)).toHaveLength(1));
    await settle(50);
    // 1回目の応答を待っている間は2回目を送らない
    expect(api.callsOf(PATH2.read)).toHaveLength(1);
    expect((api.callsOf(PATH2.read)[0]!.body as { ids: string[] }).ids).toEqual(list.slice(0, 100).map((x) => x.id));
    await act(async () => {
      first.resolve(json(200, { unreadCount: 1 }));
    });
    await waitFor(() => expect(api.callsOf(PATH2.read)).toHaveLength(2));
    expect((api.callsOf(PATH2.read)[1]!.body as { ids: string[] }).ids).toEqual([list[100]!.id]);
    await waitFor(() => expect(badgeText()).toBe('3'));
  });

  it('PG-3: 返事待ちの誘いが混ざっていても、その id はどの要求にも含めない（PG-3-22）', async () => {
    const list = [
      ...Array.from({ length: 100 }, (_, i) => createdNotice(i + 1, 'kodomo', 'sato', false)),
      invitationNotice(500, 'lab', 'kimura', 'pending', false),
      createdNotice(501, 'bousai', 'suzuki', false),
    ];
    const api = install(102, list);
    await openMain();
    await openNotices();
    await waitFor(() => expect(api.callsOf(PATH2.read)).toHaveLength(2));
    const sent = api.callsOf(PATH2.read).flatMap((c) => (c.body as { ids: string[] }).ids);
    expect(sent).not.toContain(noticeId(500));
    expect(sent).toHaveLength(101);
  });
});

describe('お知らせの失敗（PG-3-23）', () => {
  const failures: [string, () => Response | 'unreachable', string][] = [
    ['503', () => ERR.dbUnavailable(), 'データベースに接続できません'],
    ['API_UNREACHABLE', () => 'unreachable', UNREACHABLE_MESSAGE],
  ];
  for (const [label, reply, message] of failures) {
    it(`PG-3: GET /notifications が ${label} → 「${message}」を表示し、読み込み中のまま止まらず、「もう一度読み込む」で読み直せる。件数の表示は変えない（PG-3-23）`, async () => {
      const api = install(2, mixedList());
      api.on(PATH2.notifications, () => reply());
      await openMain();
      await waitFor(() => expect(badgeText()).toBe('2'));
      await openNotices();
      await waitFor(() => expect(text(detailPane())).toContain(message));
      expect(text(detailPane())).not.toContain('お知らせを読み込み中…');
      expect(badgeText()).toBe('2');
      api.on(PATH2.notifications, json(200, noticeList(mixedList())));
      fireEvent.click(within(detailPane()).getByRole('button', { name: 'もう一度読み込む' }));
      await waitFor(() => expect(noticeItems()).toHaveLength(3));
      expect(api.callsOf(PATH2.notifications)).toHaveLength(2);
      expect(document.activeElement?.id).toBe('detail-title');
    });

    it(`PG-3: POST /notifications/read が ${label} → 件数の表示を変えず、一覧はそのまま使え、既読にできなかった旨の一文が出る（PG-3-23）`, async () => {
      const api = install(2, mixedList());
      api.on(PATH2.read, () => reply());
      await openMain();
      await waitFor(() => expect(badgeText()).toBe('2'));
      await openNotices();
      await waitFor(() => expect(api.callsOf(PATH2.read)).toHaveLength(1));
      await within(detailPane()).findByText('お知らせを既読にできませんでした', { exact: false });
      expect(badgeText()).toBe('2');
      expect(noticeItems()).toHaveLength(3);
      // 一覧の操作（グループを見る）は使える
      expect(
        within(noticeOf(GROUP_NAME.kodomo)).getByRole('button', { name: `「${GROUP_NAME.kodomo}」を見る` }),
      ).toBeTruthy();
    });
  }
});

describe('知らない種類（PG-3-24）', () => {
  it('PG-3: kind が connection_request の項目を含む一覧 → 画面が壊れず、ほかのお知らせは表示され、知らない項目は汎用の文言（PG-3-24）', async () => {
    const unknown = { ...createdNotice(9, 'bousai', 'suzuki', false), kind: 'connection_request' };
    install(2, [unknown, createdNotice(2, 'kodomo', 'sato', false)]);
    await openMain();
    await openNotices();
    await waitFor(() => expect(noticeItems()).toHaveLength(2));
    expect(text(noticeItems()[0])).toContain('この種類のお知らせは、今の画面では表示できません。');
    expect(within(noticeItems()[0]!).queryByRole('button', { name: /を見る$/ })).toBeNull();
    expect(text(noticeOf(GROUP_NAME.kodomo))).toContain('を作りました');
  });
});

describe('誘いへの返事（PG-4-22・PG-4-23）', () => {
  function withInvitation(status: 'pending' | 'accepted' | 'declined' = 'pending') {
    const api = install(1, [invitationNotice(1, 'lab', 'kimura', status, status === 'pending' ? false : true)]);
    api.on(
      PATH2.accept(INVITATION_ID.lab),
      json(200, invitationBody(INVITATION_ID.lab, 'lab', 'kimura', 'self', 'accepted', 4)),
    );
    api.on(
      PATH2.decline(INVITATION_ID.lab),
      json(200, invitationBody(INVITATION_ID.lab, 'lab', 'kimura', 'self', 'declined', 3)),
    );
    return api;
  }

  it('PG-4: 返事待ちの誘いには「参加する」「辞退する」がある。承認 → accept を1回呼び、成功後に「「まちの実証実験ラボ」に参加しました」になって操作が消え、フォーカスがその文へ、GET /me で件数を取り直す（PG-4-22）', async () => {
    const api = withInvitation();
    await openMain();
    const meCalls = api.callsOf(PATH.me).length;
    await openNotices();
    await waitFor(() => expect(noticeItems()).toHaveLength(1));
    const item = noticeItems()[0]!;
    expect(within(item).getByRole('button', { name: '辞退する' })).toBeTruthy();
    // 取り直しの値は、手元の数え直し（1 − 1 = 0）と見分けるため 7 にする
    api.on(PATH.me, json(200, { ...ME, unreadNotificationCount: 7 }));
    fireEvent.click(within(item).getByRole('button', { name: '参加する' }));
    await waitFor(() => expect(api.callsOf(PATH2.accept(INVITATION_ID.lab))).toHaveLength(1));
    const status = await within(noticeItems()[0]!).findByText(`「${GROUP_NAME.lab}」に参加しました`);
    expect(within(noticeItems()[0]!).queryByRole('button', { name: '参加する' })).toBeNull();
    expect(within(noticeItems()[0]!).queryByRole('button', { name: '辞退する' })).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(status.closest('.notice__status') ?? status));
    await waitFor(() => expect(api.callsOf(PATH.me).length).toBe(meCalls + 1));
    // 取り直した件数がヘッダーの件数の表示に入る
    await waitFor(() => expect(badgeText()).toBe('7'));
    expect(text(noticeItems()[0])).not.toContain('返事待ち');
    expect(text(noticeItems()[0])).toContain('メンバー 4人');
  });

  it('PG-4: 辞退 → decline を1回呼び、「「まちの実証実験ラボ」への誘いを辞退しました」になって操作が消え、件数を取り直す（PG-4-22）', async () => {
    const api = withInvitation();
    await openMain();
    const meCalls = api.callsOf(PATH.me).length;
    await openNotices();
    await waitFor(() => expect(noticeItems()).toHaveLength(1));
    // 取り直しの値は、手元の数え直し（1 − 1 = 0）や押す前の件数（1）と見分けるため 7 にする（承認のテストと同じ）
    api.on(PATH.me, json(200, { ...ME, unreadNotificationCount: 7 }));
    fireEvent.click(within(noticeItems()[0]!).getByRole('button', { name: '辞退する' }));
    await waitFor(() => expect(api.callsOf(PATH2.decline(INVITATION_ID.lab))).toHaveLength(1));
    await within(noticeItems()[0]!).findByText(`「${GROUP_NAME.lab}」への誘いを辞退しました`);
    expect(within(noticeItems()[0]!).queryByRole('button', { name: '参加する' })).toBeNull();
    await waitFor(() => expect(api.callsOf(PATH.me).length).toBe(meCalls + 1));
    // 取り直した件数（手元の数え直し 1 − 1 = 0 と違う 7）がヘッダーの件数の表示に入る
    await waitFor(() => expect(badgeText()).toBe('7'));
    expect(api.callsOf(PATH2.accept(INVITATION_ID.lab))).toHaveLength(0);
  });

  it('PG-4: accepted・declined の項目には操作が無く、状態が文字で分かる（PG-4-22）', async () => {
    install(0, [
      invitationNotice(1, 'lab', 'kimura', 'accepted', true, INVITATION_ID.lab),
      invitationNotice(2, 'bousai', 'suzuki', 'declined', true, INVITATION_ID.bousai),
    ]);
    await openMain();
    await openNotices();
    await waitFor(() => expect(noticeItems()).toHaveLength(2));
    expect(text(noticeOf(GROUP_NAME.lab))).toContain(`「${GROUP_NAME.lab}」に参加しました`);
    expect(text(noticeOf(GROUP_NAME.bousai))).toContain(`「${GROUP_NAME.bousai}」への誘いを辞退しました`);
    expect(within(detailPane()).queryByRole('button', { name: '参加する' })).toBeNull();
    expect(within(detailPane()).queryByRole('button', { name: '辞退する' })).toBeNull();
  });

  it('PG-4: accept が 409 INVITATION_NOT_PENDING → message を表示し、お知らせの一覧を取り直して最新の状態にする（PG-4-23）', async () => {
    const api = withInvitation();
    api.on(
      PATH2.accept(INVITATION_ID.lab),
      apiError(409, 'INVITATION_NOT_PENDING', 'この誘いにはすでに返事をしています'),
    );
    await openMain();
    await openNotices();
    await waitFor(() => expect(noticeItems()).toHaveLength(1));
    api.on(PATH2.notifications, json(200, noticeList([invitationNotice(1, 'lab', 'kimura', 'declined', true)])));
    fireEvent.click(within(noticeItems()[0]!).getByRole('button', { name: '参加する' }));
    await waitFor(() => expect(api.callsOf(PATH2.notifications)).toHaveLength(2));
    await waitFor(() => expect(text(noticeItems()[0])).toContain('への誘いを辞退しました'));
    expect(text(noticeItems()[0])).toContain('この誘いにはすでに返事をしています');
    expect(within(noticeItems()[0]!).queryByRole('button', { name: '参加する' })).toBeNull();
  });

  it('PG-4: accept が 409 → 一覧の取り直しが 503 で失敗 → 今の一覧をそのまま残し（エラーの表示に替えない）、項目に 409 の message が残り、2つのボタンは押せる（notifications.md §3.4。開発 C1 の決定をサイクル2 で記録）（PG-4-23）', async () => {
    const api = withInvitation();
    api.on(
      PATH2.accept(INVITATION_ID.lab),
      apiError(409, 'INVITATION_NOT_PENDING', 'この誘いにはすでに返事をしています'),
    );
    await openMain();
    await openNotices();
    await waitFor(() => expect(noticeItems()).toHaveLength(1));
    api.on(PATH2.notifications, () => ERR.dbUnavailable());
    fireEvent.click(within(noticeItems()[0]!).getByRole('button', { name: '参加する' }));
    await waitFor(() => expect(api.callsOf(PATH2.notifications)).toHaveLength(2));
    await settle(50);
    expect(noticeItems()).toHaveLength(1);
    expect(text(detailPane())).not.toContain('データベースに接続できません');
    expect(within(detailPane()).queryByRole('button', { name: 'もう一度読み込む' })).toBeNull();
    expect(text(noticeItems()[0])).toContain('この誘いにはすでに返事をしています');
    for (const name of ['参加する', '辞退する']) {
      expect(within(noticeItems()[0]!).getByRole('button', { name }).getAttribute('aria-disabled')).not.toBe('true');
    }
  });

  it('PG-4: 誘いの項目には、返事待ちでも返事済みでも role="alert" の入れ物を最初から置く（途中で足すと読まれないことがあるため。notifications.md §2.2。開発 C1 の決定をサイクル2 で記録）（PG-4-23）', async () => {
    install(1, [
      invitationNotice(1, 'lab', 'kimura', 'pending', false, INVITATION_ID.lab),
      invitationNotice(2, 'bousai', 'suzuki', 'accepted', true, INVITATION_ID.bousai),
    ]);
    await openMain();
    await openNotices();
    await waitFor(() => expect(noticeItems()).toHaveLength(2));
    for (const name of [GROUP_NAME.lab, GROUP_NAME.bousai]) {
      expect(noticeOf(name).querySelector('[role="alert"]'), `${name} の項目に role="alert" が無い`).not.toBeNull();
    }
  });

  const others: [string, () => Response | 'unreachable', string][] = [
    ['403', () => apiError(403, 'FORBIDDEN', 'この操作を行う権限がありません'), 'この操作を行う権限がありません'],
    [
      '404',
      () => apiError(404, 'INVITATION_NOT_FOUND', '指定された誘いが見つかりません'),
      '指定された誘いが見つかりません',
    ],
    ['503', () => ERR.dbUnavailable(), 'データベースに接続できません'],
    ['API_UNREACHABLE', () => 'unreachable', UNREACHABLE_MESSAGE],
  ];
  for (const [label, reply, message] of others) {
    it(`PG-4: accept が ${label} → 「${message}」を表示し、読み込み中のまま止まらず、返事の操作がもう一度押せる（PG-4-23）`, async () => {
      const api = withInvitation();
      api.on(PATH2.accept(INVITATION_ID.lab), () => reply());
      await openMain();
      await openNotices();
      await waitFor(() => expect(noticeItems()).toHaveLength(1));
      fireEvent.click(within(noticeItems()[0]!).getByRole('button', { name: '参加する' }));
      await waitFor(() => expect(text(noticeItems()[0])).toContain(message));
      const btn = within(noticeItems()[0]!).getByRole('button', { name: '参加する' });
      expect(btn.getAttribute('aria-disabled')).not.toBe('true');
      expect(text(noticeItems()[0])).not.toContain('参加しています…');
      fireEvent.click(btn);
      await waitFor(() => expect(api.callsOf(PATH2.accept(INVITATION_ID.lab))).toHaveLength(2));
    });
  }

  it('PG-4: 送信中にもう一度押しても accept は1回（送信中のボタンは aria-disabled で disabled 属性を持たない）（PG-4-23）', async () => {
    const api = withInvitation();
    const later = deferred();
    api.on(PATH2.accept(INVITATION_ID.lab), () => later.promise);
    await openMain();
    await openNotices();
    await waitFor(() => expect(noticeItems()).toHaveLength(1));
    fireEvent.click(within(noticeItems()[0]!).getByRole('button', { name: '参加する' }));
    const busy = await within(noticeItems()[0]!).findByRole('button', { name: '参加しています…' });
    expect(busy.getAttribute('aria-disabled')).toBe('true');
    expect(busy.hasAttribute('disabled')).toBe(false);
    fireEvent.click(busy);
    fireEvent.click(within(noticeItems()[0]!).getByRole('button', { name: '辞退する' }));
    await settle();
    expect(api.callsOf(PATH2.accept(INVITATION_ID.lab))).toHaveLength(1);
    expect(api.callsOf(PATH2.decline(INVITATION_ID.lab))).toHaveLength(0);
    await act(async () => {
      later.resolve(json(200, invitationBody(INVITATION_ID.lab, 'lab', 'kimura', 'self', 'accepted', 4)));
    });
    await within(noticeItems()[0]!).findByText(`「${GROUP_NAME.lab}」に参加しました`);
  });
});

describe('承認の後の図とグループの詳細（PG-4-24）', () => {
  it('PG-4: 図の中心が自分の時に承認 → 今の中心の network を読み込み中の表示なしで取り直し、その応答で自分が新しいグループと線で結ばれる。続けて「◯◯を見る」で GET /peer-groups/<id> が1回呼ばれ、メンバー（自分を含む）が出る（PG-4-24）', async () => {
    const api = install(1, [invitationNotice(1, 'created', 'suzuki', 'pending', false, INVITATION_ID.lab)]);
    api.on(
      PATH2.accept(INVITATION_ID.lab),
      json(200, invitationBody(INVITATION_ID.lab, 'created', 'suzuki', 'self', 'accepted', 2)),
    );
    const detailAfter = groupDetail('created', ['suzuki', 'self'], { isMember: true, similarity: 0.2 });
    api.on(PATH2.group(GROUP_ID.created), json(200, detailAfter));
    await openMain();
    expect(api.callsOf(PATH.network('self'))).toHaveLength(1);
    const later = deferred();
    api.on(PATH.network('self'), () => later.promise);
    await openNotices();
    await waitFor(() => expect(noticeItems()).toHaveLength(1));
    fireEvent.click(within(noticeItems()[0]!).getByRole('button', { name: '参加する' }));
    await waitFor(() => expect(api.callsOf(PATH.network('self'))).toHaveLength(2));
    // 取り直しの間は「読み込み中」を出さない（graph.md §4.2）
    expect(graphStatus().getAttribute('data-state')).toBe('idle');
    expect(text(graphStatus())).toBe('');
    await act(async () => {
      later.resolve(json(200, NETWORK_SELF_WITH_CREATED));
    });
    await waitFor(() => expect(latestCy().$id(GROUP_ID.created).length).toBe(1));
    const line = latestCy()
      .edges('[?isMembership]')
      .filter((e) => e.data('target') === ID.self);
    expect(line).toHaveLength(1);
    expect(line[0]!.data('source')).toBe(GROUP_ID.created);

    fireEvent.click(within(noticeItems()[0]!).getByRole('button', { name: `「${GROUP_NAME.created}」を見る` }));
    await waitForDetailTitle('ピアグループの詳細');
    await waitFor(() => expect(api.callsOf(PATH2.group(GROUP_ID.created))).toHaveLength(1));
    await within(detailPane()).findByRole('button', { name: new RegExp(NAME.self) });
    expect(text(detailPane())).toContain(NAME.suzuki);
    // 「◯◯を見る」では図を取り直さない（取り直しは承認の時の1回だけ）
    expect(api.callsOf(PATH.network('self'))).toHaveLength(2);
  });
});
