// お知らせの応答の順序が入れ替わる時の回帰テスト（コードレビュー C1 提案1〜3。総合レビュー C1 要修正4。Sprint 2 サイクル2）
// 受入条件: PG-4-23（409 の後の取り直し）・PG-4-22（返事の後の件数）・PG-4-24（承認の後の図の取り直し）の、順序の入れ替わりの場合
// 画面仕様: docs/design/ui/notifications.md §3.3・§3.4、graph.md §4.2（静かな取り直し）・§4（中心の切り替えの読み上げ）
// developer の修正（sprint-2-C1-code-review-fix.md §2 の 1〜3）を直す前の実装に戻すと、それぞれのテストが失敗することを確かめた（報告 sprint-2-C2-test.md）
//   提案1: 409 → 一覧の取り直しの間に別の項目の返事が成功 → 取り直しの古い応答が届いても、その項目は返事の結果のまま
//   提案2: 返事の後の GET /me は、進行中の既読の要求（POST /notifications/read）が終わってから送る
//   提案3: 中心の切り替えの応答を待つ間に静かな取り直しが始まっても、切り替えの読み上げ（「◯◯を中心にした図を表示しました」）を引き継ぐ
import { act, cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiError, deferred, json, stubMatchMedia, type FakeApi } from './test/fake-api';
import {
  GROUP_ID,
  GROUP_NAME,
  INVITATION_ID,
  ME,
  NETWORK_SELF,
  NETWORK_SELF_WITH_CREATED,
  PATH,
  PATH2,
  createdNotice,
  installLoggedIn,
  invitationBody,
  invitationNotice,
  noticeList,
  type NoticeFixture,
} from './test/fixtures';
import { latestCy, resetCreated } from './test/cy-registry';
import { badgeText, noticeOf, openNotices, settle } from './test/groups-screen';
import { centerOn, graphPane, openMain, text, waitForCenter } from './test/screen';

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

/** ログイン済み・未読 unread 件・お知らせの一覧 list の偽の API（既読の応答は残りの未読の数） */
function install(unread: number, list: NoticeFixture[]): FakeApi {
  const api = installLoggedIn();
  api.on(PATH.me, json(200, { ...ME, unreadNotificationCount: unread }));
  api.on(PATH2.notifications, json(200, noticeList(list)));
  api.on(PATH2.read, (call) => {
    const ids = (call.body as { ids: string[] }).ids;
    return json(200, { unreadCount: list.filter((n) => !n.read && !ids.includes(n.id)).length });
  });
  return api;
}

const LAB_JOINED = `「${GROUP_NAME.lab}」に参加しました`;
const BOUSAI_JOINED = `「${GROUP_NAME.bousai}」に参加しました`;

describe('409 の後の取り直しと、その間の別の返事（コードレビュー C1 提案1）', () => {
  it('PG-4: 誘いが2件（まちの実証実験ラボ・防災テックの会）→ ラボの「参加する」が 409 → 一覧の取り直しの応答を待つ間に防災テックの会の「参加する」が 200 →「参加しました」。その後に、防災テックの会の返事より前に読まれた一覧（防災テックの会が返事待ち）が届いても、防災テックの会は「参加しました」のままで「参加する」が戻らない（PG-4-23）', async () => {
    const pendingList = [
      invitationNotice(1, 'lab', 'kimura', 'pending', false, INVITATION_ID.lab),
      invitationNotice(2, 'bousai', 'suzuki', 'pending', false, INVITATION_ID.bousai),
    ];
    const api = install(2, pendingList);
    api.on(
      PATH2.accept(INVITATION_ID.lab),
      apiError(409, 'INVITATION_NOT_PENDING', 'この誘いにはすでに返事をしています'),
    );
    api.on(
      PATH2.accept(INVITATION_ID.bousai),
      json(200, invitationBody(INVITATION_ID.bousai, 'bousai', 'suzuki', 'self', 'accepted', 3)),
    );
    await openMain();
    await openNotices();
    await waitFor(() => expect(noticeOf(GROUP_NAME.bousai)).toBeTruthy());

    // 409 の後の取り直しを止めておく。届く一覧は「ラボは辞退済み・防災テックの会は返事待ち」（防災テックの会の返事より前に読まれた）
    // Sprint 3 の読み替え（PG-7-36）: 防災テックの会の承認の後にも一覧を静かに取り直すので、3回目からは返事の後の一覧（サーバーと同じ）を返す
    const refetch = deferred();
    let listCalls = 1;
    api.on(PATH2.notifications, () => {
      listCalls += 1;
      if (listCalls === 2) return refetch.promise;
      return json(
        200,
        noticeList([
          invitationNotice(1, 'lab', 'kimura', 'declined', true, INVITATION_ID.lab),
          invitationNotice(2, 'bousai', 'suzuki', 'accepted', true, INVITATION_ID.bousai),
        ]),
      );
    });
    fireEvent.click(within(noticeOf(GROUP_NAME.lab)).getByRole('button', { name: '参加する' }));
    await waitFor(() => expect(api.callsOf(PATH2.notifications)).toHaveLength(2));

    fireEvent.click(within(noticeOf(GROUP_NAME.bousai)).getByRole('button', { name: '参加する' }));
    await waitFor(() => expect(api.callsOf(PATH2.accept(INVITATION_ID.bousai))).toHaveLength(1));
    await within(noticeOf(GROUP_NAME.bousai)).findByText(BOUSAI_JOINED);

    await act(async () => {
      refetch.resolve(
        json(
          200,
          noticeList([
            invitationNotice(1, 'lab', 'kimura', 'declined', true, INVITATION_ID.lab),
            invitationNotice(2, 'bousai', 'suzuki', 'pending', false, INVITATION_ID.bousai),
          ]),
        ),
      );
    });
    await settle(50);

    // ラボは取り直しの結果（辞退済み）、防災テックの会は手元の返事の結果（参加しました）
    await waitFor(() => expect(text(noticeOf(GROUP_NAME.lab))).toContain('への誘いを辞退しました'));
    expect(text(noticeOf(GROUP_NAME.bousai))).toContain(BOUSAI_JOINED);
    expect(within(noticeOf(GROUP_NAME.bousai)).queryByRole('button', { name: '参加する' })).toBeNull();
    expect(text(noticeOf(GROUP_NAME.bousai))).not.toContain('返事待ち');
    expect(api.callsOf(PATH2.accept(INVITATION_ID.bousai))).toHaveLength(1);
  });
});

describe('返事の後の件数の取り直しと既読の順（コードレビュー C1 提案2）', () => {
  // Sprint 3 の読み替え（PG-3-22 → FB2-6-20）: まとめての自動の既読が無くなったので、作成のお知らせを「開いて」既読の要求を出す
  it('PG-4: お知らせを開き、作成のお知らせ1件を開いて既読にする（その要求を止めておく）→ 返事待ちの誘いに「参加する」が 200 → 既読の応答が届くまで GET /me を送らない。既読の応答の後に送った GET /me の値（既読の後の件数）が件数の表示に残る（PG-4-22）', async () => {
    const list = [
      invitationNotice(1, 'lab', 'kimura', 'pending', false, INVITATION_ID.lab),
      createdNotice(2, 'kodomo', 'sato', false),
    ];
    const api = install(2, list);
    api.on(
      PATH2.accept(INVITATION_ID.lab),
      json(200, invitationBody(INVITATION_ID.lab, 'lab', 'kimura', 'self', 'accepted', 4)),
    );
    // 既読の要求を止めておく。GET /me は、既読の書き込みより前に読まれると既読にする前の多い件数（5）、後に読まれると既読の後の件数（3）を返す。
    // どちらも手元の数え直し（0）・既読の応答（1）と違う値にして、件数の表示がどの応答から来たかを見分ける
    const read = deferred();
    let readDone = false;
    api.on(PATH2.read, () => read.promise);
    await openMain();
    const meCalls = api.callsOf(PATH.me).length;
    api.on(PATH.me, () => json(200, { ...ME, unreadNotificationCount: readDone ? 3 : 5 }));
    await openNotices();
    await waitFor(() => expect(noticeOf(GROUP_NAME.kodomo)).toBeTruthy());
    // 承認の後の一覧の静かな取り直し（Sprint 3 の PG-7-36）は、この確かめ（GET /me の順番）に関わらないよう応答しないままにする
    api.on(PATH2.notifications, () => new Promise<Response>(() => {}));
    fireEvent.click(noticeOf(GROUP_NAME.kodomo).querySelector('button.notice__toggle')!);
    await waitFor(() => expect(api.callsOf(PATH2.read)).toHaveLength(1));

    fireEvent.click(within(noticeOf(GROUP_NAME.lab)).getByRole('button', { name: '参加する' }));
    await within(noticeOf(GROUP_NAME.lab)).findByText(LAB_JOINED);
    await settle(50);
    expect(api.callsOf(PATH.me), '既読の要求が終わる前に GET /me を送った').toHaveLength(meCalls);

    await act(async () => {
      readDone = true;
      read.resolve(json(200, { unreadCount: 1 }));
    });
    await waitFor(() => expect(api.callsOf(PATH.me)).toHaveLength(meCalls + 1));
    await waitFor(() => expect(badgeText()).toBe('3'));
    await settle(50);
    expect(badgeText()).toBe('3');
  });
});

describe('中心の切り替えの途中の静かな取り直しと読み上げ（コードレビュー C1 提案3）', () => {
  it('PG-4: 中心が佐藤 花子の時に、お知らせで「参加する」を押して応答を待つ間に「自分を中心に戻す」→ 承認の 200 で静かな取り直しが始まり、切り替えの要求の応答は捨てられる → 取り直しの応答で自分の図になり、「あなたを中心にした図を表示しました」が読み上げに入る（PG-4-24・graph.md §4.2）', async () => {
    const api = install(1, [invitationNotice(1, 'lab', 'kimura', 'pending', false, INVITATION_ID.lab)]);
    const accept = deferred();
    api.on(PATH2.accept(INVITATION_ID.lab), () => accept.promise);
    await openMain();
    await centerOn('sato');

    // 自分の図の要求を1つずつ止める（1つ目: 中心の切り替え、2つ目: 承認の後の静かな取り直し）
    const selfReplies: ReturnType<typeof deferred>[] = [];
    api.on(PATH.network('self'), () => {
      const d = deferred();
      selfReplies.push(d);
      return d.promise;
    });
    await openNotices();
    fireEvent.click(within(noticeOf(GROUP_NAME.lab)).getByRole('button', { name: '参加する' }));
    await waitFor(() => expect(api.callsOf(PATH2.accept(INVITATION_ID.lab))).toHaveLength(1));

    fireEvent.click(within(graphPane()).getByRole('button', { name: '自分を中心に戻す' }));
    await waitForCenter('self');
    await waitFor(() => expect(selfReplies).toHaveLength(1));

    await act(async () => {
      accept.resolve(json(200, invitationBody(INVITATION_ID.lab, 'lab', 'kimura', 'self', 'accepted', 4)));
    });
    await waitFor(() => expect(selfReplies).toHaveLength(2));

    // 静かな取り直しの応答が先に届く（切り替えの要求は世代が古いので、その後に届いても捨てられる）
    await act(async () => {
      selfReplies[1]!.resolve(json(200, NETWORK_SELF_WITH_CREATED));
    });
    await act(async () => {
      selfReplies[0]!.resolve(json(200, NETWORK_SELF));
    });
    await settle(50);
    const message = graphPane().querySelector('.graph-message');
    expect(text(message), '切り替えの読み上げが取り直しで消えた').toContain('あなたを中心にした図を表示しました');
    // テスト設計レビュー C2 提案1: 読み上げの文は切り替えでも取り直しでも同じなので、図の中身でも、古い切り替えの応答（グループ無し）を捨てたことを確かめる
    expect(
      latestCy().getElementById(GROUP_ID.created).length,
      '古い切り替えの応答が図に入った（作ったグループが消えた）',
    ).toBe(1);
  });
});
