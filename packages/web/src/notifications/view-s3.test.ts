// お知らせの表示用の純関数の Sprint 3 の部分のテスト。
// 受入条件 T3-1-20（11種の文言・返事の操作の有無・知らない種類）・FB2-3-20（誘いの返事）・FB2-6-20（開いた時に既読にするか）・
// FB2-4-21（一覧を出している時の新着の比べ方）・S3-2-20・PG-7-32（返事の後の項目）
// 画面仕様: docs/design/ui/notifications.md §8.1（種類と文言・状態の文・「見る」）・§8.2（最初の開閉）・§8.3・§8.4・§8.5・§8.9
// 関数の名前は画面仕様 §8.9 の例のとおり。置き場所 src/notifications/view.ts と戻り値の形は、このテストで仮に決めた（Sprint 3 サイクル1 テスト設計）:
//   noticeView(n, now, myId) → Sprint 2 の { badges, kindLabel, time, text, sub, actions, status, groupButton } に次を足す
//     initiallyOpen: boolean（= actionRequired）
//     reply: { approve: string; reject: string } | null（返事のボタンの文言。actionRequired が true の時だけ。actions はこれが null でないか）
//     viewButtons: { kind: 'peer' | 'group'; id: string; name: string; label: string }[]（Sprint 4 で name を足した。T4-1-02・notifications.md §9.3。端ごとの「見る」。並びは申請する側 → 相手。あなたの端には無い）
//     message: string | null（ピアどうしの申請のメッセージ。空なら「（メッセージはありません）」。ほかの種類は null）
//     text は本文（§8.1 の表）。badges の「返事待ち」は actionRequired が true の時
//   noticeEndLabel(end, myId) → 'あなた' | '佐藤 花子さん' | 'ピアグループ「防災テックの会」'
//   shouldMarkReadOnOpen(n, pending: ReadonlySet<string>) → 未読・actionRequired が false・既読の要求の応答待ちでない
//   applyReply(n, response) → 返事の応答で替えたお知らせ（connection_request は request.status、接続の申請は groupRequest を応答に。
//     actionRequired false・read true）。元のお知らせは変えない
//   hasFreshNotices(shown, fetched, sending: ReadonlySet<string>) → boolean（§8.5 の (a)(b)）
import { describe, expect, it } from 'vitest';
import {
  GROUP_ID,
  GROUP_NAME,
  ID,
  NAME,
  REQUEST_ID,
  THIS_YEAR_JST,
  connectionRequestBody,
  createdNotice,
  groupEnd,
  groupRequest,
  groupRequestNotice,
  invitationNotice,
  invitationResultNotice,
  noticeId,
  peerEnd,
  requestNotice,
  type NoticeFixture,
} from '../test/fixtures';
import { applyReply, hasFreshNotices, noticeEndLabel, noticeView, shouldMarkReadOnOpen } from './view';

const NOW = new Date(`${THIS_YEAR_JST}-10-28T03:00:00.000Z`);
const ME = ID.self;

type View = {
  badges: string[];
  kindLabel: string;
  text: string;
  status: string | null;
  actions: boolean;
  initiallyOpen: boolean;
  reply: { approve: string; reject: string } | null;
  viewButtons: { kind: 'peer' | 'group'; id: string; name: string; label: string }[];
  message: string | null;
};

function view(n: unknown): View {
  return (noticeView as unknown as (n: unknown, now: Date, myId: string) => View)(n, NOW, ME);
}

const SATO_REQ = { id: REQUEST_ID.fromSato, status: 'pending' as const, message: '子ども食堂の\n取り組みについて' };

/** 「防災テックの会」（4人）→「まちの実証実験ラボ」（3人）。鈴木 一郎が申請 */
function bousaiToLab(extra: Partial<Parameters<typeof groupRequest>[0]> = {}) {
  return groupRequest({ from: groupEnd('bousai', 4), to: groupEnd('lab', 3), requestedBy: 'suzuki', ...extra });
}

describe('noticeView の11種（notifications.md §8.1。T3-1-20）', () => {
  it('T3-1: group_created →「新しいピアグループ」・Sprint 2 の本文・返事なし・閉じて出る（T3-1-20）', () => {
    const v = view(createdNotice(1, 'kodomo', 'sato', false));
    expect(v.kindLabel).toBe('新しいピアグループ');
    expect(v.text).toBe(`${NAME.sato}さんが、ピアグループ「${GROUP_NAME.kodomo}」を作りました。`);
    expect(v.reply).toBeNull();
    expect(v.actions).toBe(false);
    expect(v.initiallyOpen).toBe(false);
    expect(v.badges).toEqual(['未読']);
  });

  it('T3-1: group_invitation（返事待ち）→「誘い」・返事「参加する」「辞退する」・最初から開いている・印「未読」「返事待ち」（T3-1-20）', () => {
    const v = view(invitationNotice(2, 'lab', 'kimura', 'pending', false));
    expect(v.kindLabel).toBe('誘い');
    expect(v.text).toBe(`${NAME.kimura}さんが、あなたをピアグループ「${GROUP_NAME.lab}」に誘っています。`);
    expect(v.reply).toEqual({ approve: '参加する', reject: '辞退する' });
    expect(v.initiallyOpen).toBe(true);
    expect(v.badges).toEqual(['未読', '返事待ち']);
  });

  it('FB2-3: group_invitation_accepted →「誘いの返事」・誰が承認したかとグループの名前・「「防災テックの会」を見る」・返事なし（FB2-3-20・T3-1-20）', () => {
    const v = view(invitationResultNotice(3, 'group_invitation_accepted', 'bousai', 'sato', false, 5));
    expect(v.kindLabel).toBe('誘いの返事');
    expect(v.text).toBe(
      `${NAME.sato}さんが、ピアグループ「${GROUP_NAME.bousai}」への誘いを受けて、メンバーになりました。`,
    );
    expect(v.reply).toBeNull();
    expect(v.viewButtons).toEqual([
      { kind: 'group', id: GROUP_ID.bousai, name: GROUP_NAME.bousai, label: `「${GROUP_NAME.bousai}」を見る` },
    ]);
  });

  it('FB2-3: group_invitation_declined →「誘いの返事」・誰が辞退したか・グループを見るボタン・返事なし（FB2-3-20・T3-1-20）', () => {
    const v = view(invitationResultNotice(4, 'group_invitation_declined', 'bousai', 'sato', true));
    expect(v.kindLabel).toBe('誘いの返事');
    expect(v.text).toBe(`${NAME.sato}さんが、ピアグループ「${GROUP_NAME.bousai}」への誘いを辞退しました。`);
    expect(v.reply).toBeNull();
    expect(v.viewButtons.map((b) => b.label)).toEqual([`「${GROUP_NAME.bousai}」を見る`]);
    expect(v.badges).toEqual([]);
  });

  it('S3-2: connection_request（返事待ち）→「つながりの申請」・申請した人の名前・メッセージ・返事「承認する」「辞退する」・「佐藤 花子さんの詳細を見る」（T3-1-20・S3-2-20）', () => {
    const v = view(requestNotice(5, 'connection_request', 'sato', SATO_REQ, false));
    expect(v.kindLabel).toBe('つながりの申請');
    expect(v.text).toBe(`${NAME.sato}さんから、つながりの申請が届きました。`);
    expect(v.message).toBe('子ども食堂の\n取り組みについて');
    expect(v.reply).toEqual({ approve: '承認する', reject: '辞退する' });
    expect(v.viewButtons).toEqual([
      { kind: 'peer', id: ID.sato, name: NAME.sato, label: `${NAME.sato}さんの詳細を見る` },
    ]);
    expect(v.status).toBeNull();
  });

  it('S3-2: connection_request のメッセージが空 →「（メッセージはありません）」（T3-1-20）', () => {
    const v = view(requestNotice(5, 'connection_request', 'sato', { ...SATO_REQ, message: '' }, false));
    expect(v.message).toBe('（メッセージはありません）');
  });

  it('S3-2: connection_request が終わった（accepted・declined・cancelled）→ 返事なし・状態の文（§8.1 の状態の表）（S3-2-20・S3-3-30）', () => {
    const cases: [string, string][] = [
      ['accepted', `${NAME.sato}さんとつながりました。`],
      ['declined', `${NAME.sato}さんの申請を辞退しました。`],
      ['cancelled', `${NAME.sato}さんが申請を取り消しました。`],
    ];
    for (const [status, text] of cases) {
      const v = view(
        requestNotice(5, 'connection_request', 'sato', { ...SATO_REQ, status: status as 'accepted' }, true, false),
      );
      expect(v.reply, status).toBeNull();
      expect(v.status, status).toBe(text);
      expect(v.badges, status).toEqual([]);
    }
  });

  it('S3-1: connection_request_accepted・_declined →「つながりの申請の結果」・本文・返事なし・ピアの「見る」（T3-1-20）', () => {
    const acc = view(
      requestNotice(6, 'connection_request_accepted', 'sato', { ...SATO_REQ, status: 'accepted' }, false),
    );
    expect(acc.kindLabel).toBe('つながりの申請の結果');
    expect(acc.text).toBe(`${NAME.sato}さんが、あなたのつながりの申請を承認しました。つながりました。`);
    expect(acc.reply).toBeNull();
    expect(acc.viewButtons.map((b) => b.label)).toEqual([`${NAME.sato}さんの詳細を見る`]);
    const dec = view(
      requestNotice(7, 'connection_request_declined', 'sato', { ...SATO_REQ, status: 'declined' }, false),
    );
    expect(dec.text).toBe(`${NAME.sato}さんが、あなたのつながりの申請を辞退しました。`);
    expect(dec.reply).toBeNull();
  });

  it('PG-7: group_request_proposed（賛否できる）→「グループからの申請」・申請する側と相手の名前・返事「賛成する」「反対する」・端ごとの「見る」（申請する側 → 相手）（T3-1-20・PG-7-32）', () => {
    const req = bousaiToLab({ stage: 'from', votes: { approvals: 1, canVote: true } });
    const v = view(groupRequestNotice(8, 'group_request_proposed', 'suzuki', req, false));
    expect(v.kindLabel).toBe('グループからの申請');
    expect(v.text).toBe(
      `${NAME.suzuki}さんが、ピアグループ「${GROUP_NAME.bousai}」として、ピアグループ「${GROUP_NAME.lab}」へ接続を申請しました。`,
    );
    expect(v.reply).toEqual({ approve: '賛成する', reject: '反対する' });
    expect(v.viewButtons.map((b) => b.label)).toEqual([
      `「${GROUP_NAME.bousai}」を見る`,
      `「${GROUP_NAME.lab}」を見る`,
    ]);
    expect(v.initiallyOpen).toBe(true);
    expect(v.badges).toEqual(['未読', '返事待ち']);
  });

  it('PG-7: group_request_received（申請する側がピア、相手がグループ）→「接続の申請」・「佐藤 花子さんから、ピアグループ「防災テックの会」へ接続の申請が届きました。」・賛成・反対（T3-1-20・PG-7-32）', () => {
    const req = groupRequest({
      from: peerEnd('sato'),
      to: groupEnd('bousai', 4),
      requestedBy: 'sato',
      votes: { canVote: true },
    });
    const v = view(groupRequestNotice(9, 'group_request_received', 'sato', req, false));
    expect(v.kindLabel).toBe('接続の申請');
    expect(v.text).toBe(`${NAME.sato}さんから、ピアグループ「${GROUP_NAME.bousai}」へ接続の申請が届きました。`);
    expect(v.reply).toEqual({ approve: '賛成する', reject: '反対する' });
    expect(v.viewButtons).toEqual([
      { kind: 'peer', id: ID.sato, name: NAME.sato, label: `${NAME.sato}さんの詳細を見る` },
      { kind: 'group', id: GROUP_ID.bousai, name: GROUP_NAME.bousai, label: `「${GROUP_NAME.bousai}」を見る` },
    ]);
  });

  it('PG-7: group_request_received（申請する側がグループ）→「鈴木 一郎さんが、ピアグループ「防災テックの会」として、ピアグループ「まちの実証実験ラボ」へ接続を申請しました。」（T3-1-20）', () => {
    const v = view(
      groupRequestNotice(10, 'group_request_received', 'suzuki', bousaiToLab({ votes: { canVote: true } }), false),
    );
    expect(v.text).toBe(
      `${NAME.suzuki}さんが、ピアグループ「${GROUP_NAME.bousai}」として、ピアグループ「${GROUP_NAME.lab}」へ接続を申請しました。`,
    );
  });

  it('PG-7: group_request_received（相手があなた）→「…として、あなたへ接続を申請しました。」・返事は「承認する」「辞退する」・あなたの端には「見る」が無い（T3-1-20・PG-7-32）', () => {
    const req = groupRequest({
      from: groupEnd('kodomo', 4),
      to: peerEnd('self'),
      requestedBy: 'sato',
      votes: { canVote: true },
    });
    const v = view(groupRequestNotice(11, 'group_request_received', 'sato', req, false));
    expect(v.text).toBe(`${NAME.sato}さんが、ピアグループ「${GROUP_NAME.kodomo}」として、あなたへ接続を申請しました。`);
    expect(v.reply).toEqual({ approve: '承認する', reject: '辞退する' });
    expect(v.viewButtons.map((b) => b.label)).toEqual([`「${GROUP_NAME.kodomo}」を見る`]);
  });

  it('PG-7: group_request_received で actor が自分（両方のグループに入っている人。改善候補3）→「あなたがピアグループ「…」として申請した…」の文（T3-1-20）', () => {
    const req = groupRequest({
      from: groupEnd('lab', 3),
      to: groupEnd('bousai', 4),
      requestedBy: 'self',
      votes: { canVote: true },
    });
    const v = view(groupRequestNotice(12, 'group_request_received', 'self', req, false));
    expect(v.text).toBe(
      `あなたがピアグループ「${GROUP_NAME.lab}」として申請したピアグループ「${GROUP_NAME.bousai}」への接続が、「${GROUP_NAME.bousai}」に届きました。あなたは「${GROUP_NAME.bousai}」のメンバーでもあるので、こちらの側でも賛成か反対かを選んでください。`,
    );
  });

  it('PG-7: group_request_accepted →「接続の申請の結果」・成立の文（最後に決めた人の名前）・返事なし（T3-1-20）', () => {
    const toLab = view(
      groupRequestNotice(13, 'group_request_accepted', 'kimura', bousaiToLab({ status: 'accepted' }), false),
    );
    expect(toLab.kindLabel).toBe('接続の申請の結果');
    expect(toLab.text).toBe(
      `ピアグループ「${GROUP_NAME.bousai}」とピアグループ「${GROUP_NAME.lab}」の接続が成立しました（最後に ${NAME.kimura}さんが賛成）。`,
    );
    expect(toLab.reply).toBeNull();
    const fromMe = view(
      groupRequestNotice(
        14,
        'group_request_accepted',
        'suzuki',
        groupRequest({ from: peerEnd('self'), to: groupEnd('bousai', 4), requestedBy: 'self', status: 'accepted' }),
        false,
      ),
    );
    expect(fromMe.text).toBe(
      `あなたとピアグループ「${GROUP_NAME.bousai}」の接続が成立しました（最後に ${NAME.suzuki}さんが賛成）。`,
    );
    const toPeer = view(
      groupRequestNotice(
        15,
        'group_request_accepted',
        'sato',
        groupRequest({ from: groupEnd('bousai', 4), to: peerEnd('sato'), requestedBy: 'self', status: 'accepted' }),
        false,
      ),
    );
    expect(toPeer.text).toBe(
      `${NAME.sato}さんが、ピアグループ「${GROUP_NAME.bousai}」からの接続の申請を承認しました。接続が成立しました。`,
    );
  });

  it('PG-7: group_request_declined → 申請する側で決まった・相手のグループで決まった・相手のピアが辞退した、の3つの文（T3-1-20）', () => {
    const fromSide = view(
      groupRequestNotice(
        16,
        'group_request_declined',
        'takahashi',
        bousaiToLab({ status: 'declined', stage: 'from' }),
        false,
      ),
    );
    expect(fromSide.text).toBe(
      `ピアグループ「${GROUP_NAME.bousai}」からピアグループ「${GROUP_NAME.lab}」への接続の申請は、「${GROUP_NAME.bousai}」で反対が半数を超え、取りやめになりました（最後に ${NAME.takahashi}さんが反対）。`,
    );
    const toSide = view(
      groupRequestNotice(
        17,
        'group_request_declined',
        'kimura',
        bousaiToLab({ status: 'declined', stage: 'to' }),
        false,
      ),
    );
    expect(toSide.text).toBe(
      `ピアグループ「${GROUP_NAME.bousai}」からピアグループ「${GROUP_NAME.lab}」への接続の申請は、「${GROUP_NAME.lab}」で反対が半数を超え、成立しませんでした（最後に ${NAME.kimura}さんが反対）。`,
    );
    const toPeer = view(
      groupRequestNotice(
        18,
        'group_request_declined',
        'sato',
        groupRequest({ from: groupEnd('bousai', 4), to: peerEnd('sato'), requestedBy: 'self', status: 'declined' }),
        false,
      ),
    );
    expect(toPeer.text).toBe(
      `${NAME.sato}さんが、ピアグループ「${GROUP_NAME.bousai}」からの接続の申請を辞退しました。`,
    );
    expect(toPeer.reply).toBeNull();
  });

  it('T3-1: actionRequired が false の接続の申請のお知らせ（賛否済み・まだ届いていない）には返事が無く、閉じて出る（T3-1-20）', () => {
    const voted = bousaiToLab({ votes: { approvals: 1, myVote: 'approve', canVote: false } });
    const v = view(groupRequestNotice(19, 'group_request_received', 'suzuki', voted, true));
    expect(v.reply).toBeNull();
    expect(v.actions).toBe(false);
    expect(v.initiallyOpen).toBe(false);
    expect(v.status).toBe('あなたは賛成しました。');
  });

  it('T3-1: 知らない種類（11種以外。例 group_left）→「お知らせ」・汎用の文言、group・actor の無い形でも壊れない（PG-3-24 の読み替え）（T3-1-20）', () => {
    const odd = {
      id: noticeId(20),
      kind: 'group_left',
      createdAt: '2026-10-26T09:30:00.000Z',
      read: false,
      actionRequired: false,
    };
    const v = view(odd);
    expect(v.kindLabel).toBe('お知らせ');
    expect(v.text).toBe('この種類のお知らせは、今の画面では表示できません。');
    expect(v.reply).toBeNull();
    expect(v.viewButtons).toEqual([]);
  });
});

describe('接続の申請のお知らせの状態の文（notifications.md §8.1 の状態の表。PG-7-32）', () => {
  const cases: [string, Parameters<typeof groupRequest>[0], string, string | null][] = [
    [
      '返事待ち・反対済み',
      {
        from: peerEnd('sato'),
        to: groupEnd('bousai', 4),
        requestedBy: 'sato',
        votes: { rejections: 1, myVote: 'reject' },
      },
      'group_request_received',
      'あなたは反対しました。',
    ],
    [
      '返事待ち・proposed で stage が to（申請する側の賛成が半数を超えて届いた）',
      { from: groupEnd('bousai', 4), to: groupEnd('lab', 3), requestedBy: 'suzuki', stage: 'to' },
      'group_request_proposed',
      `「${GROUP_NAME.bousai}」で賛成が半数を超え、「${GROUP_NAME.lab}」に届きました。`,
    ],
    [
      '成立',
      { from: groupEnd('bousai', 4), to: groupEnd('lab', 3), requestedBy: 'suzuki', status: 'accepted' },
      'group_request_received',
      '接続が成立しました。',
    ],
    [
      '不成立（申請する側で決まった）',
      { from: groupEnd('bousai', 4), to: groupEnd('lab', 3), requestedBy: 'suzuki', status: 'declined', stage: 'from' },
      'group_request_proposed',
      `「${GROUP_NAME.bousai}」で反対が半数を超え、取りやめになりました。`,
    ],
    [
      '不成立（相手のグループで決まった）',
      { from: groupEnd('bousai', 4), to: groupEnd('lab', 3), requestedBy: 'suzuki', status: 'declined' },
      'group_request_received',
      `「${GROUP_NAME.lab}」で反対が半数を超え、成立しませんでした。`,
    ],
    [
      '不成立（相手のピアが辞退）',
      { from: groupEnd('bousai', 4), to: peerEnd('sato'), requestedBy: 'suzuki', status: 'declined' },
      'group_request_proposed',
      `${NAME.sato}さんが辞退しました。`,
    ],
    [
      '不成立（相手のあなたが辞退）',
      { from: groupEnd('kodomo', 4), to: peerEnd('self'), requestedBy: 'sato', status: 'declined' },
      'group_request_received',
      'あなたが辞退しました。',
    ],
    [
      '取り消し（ほかの人が申請した）',
      { from: groupEnd('bousai', 4), to: groupEnd('lab', 3), requestedBy: 'suzuki', status: 'cancelled' },
      'group_request_received',
      `${NAME.suzuki}さんが申請を取り消しました。`,
    ],
    [
      '取り消し（あなたが申請した）',
      { from: peerEnd('self'), to: groupEnd('lab', 3), requestedBy: 'self', status: 'cancelled' },
      'group_request_received',
      'あなたが申請を取り消しました。',
    ],
    [
      '返事待ち・賛否できない（まだ自分の側に届いていない等）',
      { from: groupEnd('bousai', 4), to: groupEnd('lab', 3), requestedBy: 'suzuki', votes: { canVote: false } },
      'group_request_received',
      null,
    ],
  ];
  for (const [label, args, kind, status] of cases) {
    it(`PG-7: ${label} → ${status === null ? '状態の文なし' : `「${status}」`}（PG-7-32）`, () => {
      const n = groupRequestNotice(30, kind as 'group_request_received', 'suzuki', groupRequest(args), true, false);
      expect(view(n).status).toBe(status);
    });
  }
});

describe('noticeEndLabel（notifications.md §8.1）', () => {
  it('T3-1: 自分 →「あなた」、ピア →「佐藤 花子さん」、グループ →「ピアグループ「防災テックの会」」（T3-1-20）', () => {
    const fn = noticeEndLabel as unknown as (end: unknown, myId: string) => string;
    expect(fn(peerEnd('self'), ME)).toBe('あなた');
    expect(fn(peerEnd('sato'), ME)).toBe(`${NAME.sato}さん`);
    expect(fn(groupEnd('bousai', 4), ME)).toBe(`ピアグループ「${GROUP_NAME.bousai}」`);
  });
});

describe('shouldMarkReadOnOpen（notifications.md §8.3。FB2-6-20）', () => {
  const fn = shouldMarkReadOnOpen as unknown as (n: unknown, pending: ReadonlySet<string>) => boolean;

  it('FB2-6: 未読で actionRequired が false → 呼ぶ（FB2-6-20）', () => {
    expect(fn(createdNotice(1, 'kodomo', 'sato', false), new Set())).toBe(true);
  });

  it('FB2-6: 既読 → 呼ばない（FB2-6-20）', () => {
    expect(fn(createdNotice(1, 'kodomo', 'sato', true), new Set())).toBe(false);
  });

  it('FB2-6: actionRequired が true（返事待ちの誘い・申請）→ 呼ばない（FB2-6-20）', () => {
    expect(fn(invitationNotice(2, 'lab', 'kimura', 'pending', false), new Set())).toBe(false);
    expect(fn(requestNotice(3, 'connection_request', 'sato', SATO_REQ, false), new Set())).toBe(false);
  });

  it('FB2-6: 同じ項目の既読の要求が応答待ち → 呼ばない（FB2-6-20）', () => {
    expect(fn(createdNotice(1, 'kodomo', 'sato', false), new Set([noticeId(1)]))).toBe(false);
  });
});

describe('applyReply（notifications.md §8.4。S3-2-20・PG-7-32）', () => {
  const fn = applyReply as unknown as (n: unknown, res: unknown) => NoticeFixture;

  it('S3-2: connection_request に承認の応答（ConnectionRequest・accepted）→ request.status が accepted、actionRequired false・read true。元のお知らせは変えない（S3-2-20）', () => {
    const n = requestNotice(5, 'connection_request', 'sato', SATO_REQ, false);
    const before = structuredClone(n);
    const out = fn(n, connectionRequestBody(REQUEST_ID.fromSato, 'sato', 'self', 'accepted', SATO_REQ.message));
    expect(out.request?.status).toBe('accepted');
    expect(out.actionRequired).toBe(false);
    expect(out.read).toBe(true);
    expect(n).toEqual(before);
    expect(view(out).status).toBe(`${NAME.sato}さんとつながりました。`);
  });

  it('PG-7: group_request_received に賛成の応答（GroupConnectionRequest）→ groupRequest が応答のもの、actionRequired false・read true（PG-7-32）', () => {
    const req = bousaiToLab({ votes: { canVote: true } });
    const n = groupRequestNotice(9, 'group_request_received', 'suzuki', req, false);
    const res = bousaiToLab({ votes: { approvals: 1, myVote: 'approve', canVote: false } });
    const out = fn(n, res);
    expect(out.groupRequest).toEqual(res);
    expect(out.actionRequired).toBe(false);
    expect(out.read).toBe(true);
    expect(view(out).reply).toBeNull();
  });
});

describe('hasFreshNotices（notifications.md §8.5。FB2-4-21）', () => {
  const fn = hasFreshNotices as unknown as (
    shown: unknown[],
    fetched: unknown[],
    sending: ReadonlySet<string>,
  ) => boolean;
  const pendingReq = requestNotice(1, 'connection_request', 'sato', SATO_REQ, false);
  const created = createdNotice(2, 'kodomo', 'sato', true);

  it('FB2-4: 同じ一覧 → false（FB2-4-21）', () => {
    expect(fn([pendingReq, created], [pendingReq, created], new Set())).toBe(false);
  });

  it('FB2-4: (a) 表示中に無い id がある → true（FB2-4-21）', () => {
    const fresh = createdNotice(3, 'bousai', 'suzuki', false);
    expect(fn([pendingReq, created], [fresh, pendingReq, created], new Set())).toBe(true);
  });

  it('FB2-4: (b) 表示中の返事待ちの項目が応答で返事待ちでない → true（FB2-4-21）', () => {
    const done = { ...pendingReq, actionRequired: false, read: true, request: { ...SATO_REQ, status: 'cancelled' } };
    expect(fn([pendingReq, created], [done, created], new Set())).toBe(true);
  });

  it('FB2-4: 未読の件数が同じで中身が入れ替わった（返事待ちの1件が既読になり、結果の1件が未読で届く）→ true（FB2-4-21）', () => {
    const groupReq = groupRequestNotice(
      4,
      'group_request_received',
      'sato',
      groupRequest({ from: peerEnd('sato'), to: groupEnd('bousai', 4), requestedBy: 'sato', votes: { canVote: true } }),
      false,
    );
    const decided = { ...groupReq, read: true, actionRequired: false };
    const result = groupRequestNotice(
      5,
      'group_request_accepted',
      'suzuki',
      groupRequest({ from: peerEnd('sato'), to: groupEnd('bousai', 4), requestedBy: 'sato', status: 'accepted' }),
      false,
    );
    expect(fn([groupReq, created], [result, decided, created], new Set())).toBe(true);
  });

  it('FB2-4: 自分が送信中の項目が返事待ちでなくなっただけ → false（FB2-4-21）', () => {
    const done = { ...pendingReq, actionRequired: false, read: true, request: { ...SATO_REQ, status: 'accepted' } };
    expect(fn([pendingReq, created], [done, created], new Set([pendingReq.id]))).toBe(false);
  });

  it('FB2-4: 表示中の項目が応答に無い（数百件の後ろに外れた等）だけ → false（(a)(b) のどちらでもない）（FB2-4-21）', () => {
    expect(fn([pendingReq, created], [pendingReq], new Set())).toBe(false);
  });
});
