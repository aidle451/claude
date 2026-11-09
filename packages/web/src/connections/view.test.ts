// つながる（申請・取り消し・承認・賛否）の表示用の純関数のテスト。
// 受入条件 S3-1-20（ピアの詳細の状態）・PG-7-30（グループの詳細の状態）・PG-7-31（グループとして申請する候補）・
// PG-7-32・PG-7-33（賛否の数の行・段階・端の書き方）
// 画面仕様: docs/design/ui/connections.md §2.1・§3.1・§4.1・§5・§6.1・§9
// 関数の名前は画面仕様 §9 のとおり。置き場所 src/connections/view.ts と戻り値の形は、このテストで仮に決めた（Sprint 3 サイクル1 テスト設計）:
//   peerConnectState(detail: { id; relationToMe: { hop; pendingRequest } }, myId)
//     → 'self' | 'connected' | 'can-request' | 'outgoing' | 'incoming'（§2.1 の5状態）
//   groupConnectState(detail: { relationToMe: { isMember; connected }; connectionRequests }, myId)
//     → 'member' | 'connected' | 'outgoing' | 'incoming' | 'not-yet' | 'can-request'（§3.1 の6状態。「あなたとの申請」は status が pending のものだけ）
//   groupAsOptions(myGroups: PeerGroupSummary[], target)
//     target は { kind: 'peer'; groups: PeerGroupSummary[] } か { kind: 'group'; id; connectionRequests: GroupConnectionRequest[] }
//     → { options: PeerGroupSummary[]; pendingWith: PeerGroupSummary[] }
//       options は選べるグループ（myGroups の順）、pendingWith は相手との返事待ちの申請があるので除いたグループ（§4.2 の文を作るため）
//   endLabel(end: ConnectionEnd, myId) → 'あなた' | '佐藤 花子さん' | '防災テックの会'（§6.1）
//   stageLine(request: GroupConnectionRequest, myId) → 「いま: …」の文（§6.1）
//   voteLines(request: GroupConnectionRequest, myId) → string[]（§5 の行を上から順に。返事のボタンとその下の注意の文は含めない）
//   needToDecide(memberCount) → Math.floor(memberCount / 2) + 1
// 型は openapi 0.4.0（@scb/shared の生成前のため、テストの中ではフィクスチャの形で渡す）
import { describe, expect, it } from 'vitest';
import {
  GROUP_ID,
  GROUP_NAME,
  GROUP_REQUEST_ID,
  ID,
  NAME,
  REQUEST_AT,
  type GroupRequestFixture,
  groupEnd,
  groupRequest,
  peerEnd,
} from '../test/fixtures';
import {
  endLabel,
  groupAsOptions,
  groupConnectState,
  needToDecide,
  peerConnectState,
  stageLine,
  voteLines,
} from './view';

const ME = ID.self;

type AnyArgs = (...args: never[]) => unknown;
/** 生成前の型と食い違っても、形はフィクスチャのまま渡す */
function call<F extends AnyArgs>(fn: F, ...args: unknown[]): ReturnType<F> {
  return (fn as unknown as (...a: unknown[]) => ReturnType<F>)(...args);
}

function peerDetail(id: string, hop: number | null, pending: null | { direction: 'outgoing' | 'incoming' }) {
  return {
    id,
    relationToMe: {
      hop,
      pendingRequest: pending && {
        id: 'ffffffff-0000-4000-8000-000000000001',
        message: '',
        createdAt: REQUEST_AT,
        ...pending,
      },
    },
  };
}

describe('peerConnectState（connections.md §2.1。S3-1-20）', () => {
  it('S3-1: 自分（id が自分）→ self（欄ごと出さない）（S3-1-20）', () => {
    expect(call(peerConnectState, peerDetail(ME, 0, null), ME)).toBe('self');
  });

  it('S3-1: hop が 1 → connected（申請の操作は無い）（S3-1-20）', () => {
    expect(call(peerConnectState, peerDetail(ID.suzuki, 1, null), ME)).toBe('connected');
  });

  it('S3-1: hop が 1 でなく pendingRequest が null → can-request（hop 2・3・null のどれも）（S3-1-20）', () => {
    for (const hop of [2, 3, null]) {
      expect(call(peerConnectState, peerDetail(ID.sato, hop, null), ME), `hop ${String(hop)}`).toBe('can-request');
    }
  });

  it('S3-1: pendingRequest.direction が outgoing → outgoing、incoming → incoming（S3-1-20）', () => {
    expect(call(peerConnectState, peerDetail(ID.sato, 2, { direction: 'outgoing' }), ME)).toBe('outgoing');
    expect(call(peerConnectState, peerDetail(ID.sato, null, { direction: 'incoming' }), ME)).toBe('incoming');
  });
});

/** グループの詳細の一部（§3.1 の判定に使う所だけ） */
function groupDetail(rel: { isMember: boolean; connected: boolean }, requests: GroupRequestFixture[] = []) {
  return { id: GROUP_ID.kodomo, relationToMe: { similarity: 0, ...rel }, connectionRequests: requests };
}

describe('groupConnectState（connections.md §3.1。PG-7-30）', () => {
  const NOT = { isMember: false, connected: false };

  it('PG-7: isMember が true → member（あなたとしての申請は出さない）（PG-7-30）', () => {
    expect(call(groupConnectState, groupDetail({ isMember: true, connected: false }), ME)).toBe('member');
  });

  it('PG-7: connected が true → connected（PG-7-30）', () => {
    expect(call(groupConnectState, groupDetail({ isMember: false, connected: true }), ME)).toBe('connected');
  });

  it('PG-7: あなた → このグループの返事待ちの申請 → outgoing（PG-7-30）', () => {
    const req = groupRequest({ from: peerEnd('self'), to: groupEnd('kodomo', 2), requestedBy: 'self' });
    expect(call(groupConnectState, groupDetail(NOT, [req]), ME)).toBe('outgoing');
  });

  it('PG-7: このグループ → あなたの返事待ちの申請で stage が to → incoming、stage が from → not-yet（まだ届いていない）（PG-7-30・PG-7-33）', () => {
    const to = groupRequest({ from: groupEnd('kodomo', 2), to: peerEnd('self'), requestedBy: 'sato', stage: 'to' });
    expect(call(groupConnectState, groupDetail(NOT, [to]), ME)).toBe('incoming');
    const from = groupRequest({ from: groupEnd('kodomo', 2), to: peerEnd('self'), requestedBy: 'sato', stage: 'from' });
    expect(call(groupConnectState, groupDetail(NOT, [from]), ME)).toBe('not-yet');
  });

  it('PG-7: あなたとの申請が無い（ほかのピア・グループとの申請だけ）→ can-request（PG-7-30）', () => {
    const other = groupRequest({ from: peerEnd('sato'), to: groupEnd('kodomo', 2), requestedBy: 'sato' });
    expect(call(groupConnectState, groupDetail(NOT, [other]), ME)).toBe('can-request');
    expect(call(groupConnectState, groupDetail(NOT, []), ME)).toBe('can-request');
  });

  it('PG-7: 手元で取り消して終わった（cancelled）あなたとの申請だけが残っている → can-request（§6.2「欄を「申請できる」に戻す」）（PG-7-30・PG-7-33）', () => {
    const done = groupRequest({
      from: peerEnd('self'),
      to: groupEnd('kodomo', 2),
      requestedBy: 'self',
      status: 'cancelled',
    });
    expect(call(groupConnectState, groupDetail(NOT, [done]), ME)).toBe('can-request');
  });
});

const BOUSAI = { id: GROUP_ID.bousai, name: GROUP_NAME.bousai, memberCount: 4 };
const KODOMO = { id: GROUP_ID.kodomo, name: GROUP_NAME.kodomo, memberCount: 4 };
const LAB = { id: GROUP_ID.lab, name: GROUP_NAME.lab, memberCount: 3 };

describe('groupAsOptions（connections.md §4.1。PG-7-31）', () => {
  it('PG-7: 相手がピアの時は、相手が入っているグループ（相手の詳細の groups）を除く。並びはあなたのグループの順（PG-7-31）', () => {
    const r = call(groupAsOptions, [BOUSAI, KODOMO, LAB], { kind: 'peer', id: ID.sato, groups: [KODOMO] }) as {
      options: { id: string }[];
    };
    expect(r.options.map((g) => g.id)).toEqual([GROUP_ID.bousai, GROUP_ID.lab]);
  });

  it('PG-7: 相手がグループの時は、相手のグループ自身と、相手の connectionRequests にそのグループとの返事待ちの申請があるグループを除く（除いた理由が分かる）（PG-7-31）', () => {
    const pending = groupRequest({
      id: GROUP_REQUEST_ID.b,
      from: groupEnd('bousai', 4),
      to: groupEnd('lab', 3),
      requestedBy: 'self',
      stage: 'from',
    });
    const r = call(groupAsOptions, [BOUSAI, KODOMO, LAB], {
      kind: 'group',
      id: GROUP_ID.lab,
      connectionRequests: [pending],
    }) as { options: { id: string }[]; pendingWith: { id: string }[] };
    expect(r.options.map((g) => g.id)).toEqual([GROUP_ID.kodomo]);
    expect(r.pendingWith.map((g) => g.id)).toEqual([GROUP_ID.bousai]);
  });

  it('PG-7: 返事待ちでない（終わった）申請は除く理由にしない（PG-7-31）', () => {
    const done = groupRequest({
      from: groupEnd('bousai', 4),
      to: groupEnd('lab', 3),
      requestedBy: 'self',
      status: 'declined',
    });
    const r = call(groupAsOptions, [BOUSAI], { kind: 'group', id: GROUP_ID.lab, connectionRequests: [done] }) as {
      options: { id: string }[];
    };
    expect(r.options.map((g) => g.id)).toEqual([GROUP_ID.bousai]);
  });

  it('PG-7: どのグループにも入っていない → options は空。全部が除かれた時も空（PG-7-31）', () => {
    const none = call(groupAsOptions, [], { kind: 'peer', id: ID.sato, groups: [] }) as { options: unknown[] };
    expect(none.options).toEqual([]);
    const all = call(groupAsOptions, [KODOMO], { kind: 'peer', id: ID.sato, groups: [KODOMO] }) as {
      options: unknown[];
    };
    expect(all.options).toEqual([]);
  });
});

describe('endLabel（connections.md §6.1。PG-7-33）', () => {
  it('PG-7: あなた →「あなた」、ピア →「佐藤 花子さん」、グループ →「防災テックの会」（詳細の中なので「ピアグループ」は付けない）（PG-7-33）', () => {
    expect(call(endLabel, peerEnd('self'), ME)).toBe('あなた');
    expect(call(endLabel, peerEnd('sato'), ME)).toBe(`${NAME.sato}さん`);
    expect(call(endLabel, groupEnd('bousai', 4), ME)).toBe(GROUP_NAME.bousai);
  });
});

describe('stageLine（connections.md §6.1 の「いま」。PG-7-33）', () => {
  it('PG-7: 段階 from・相手がグループ →「いま: 「防災テックの会」で賛否を集めています（まだ「まちの実証実験ラボ」には届いていません）」（PG-7-33）', () => {
    const r = groupRequest({
      from: groupEnd('bousai', 4),
      to: groupEnd('lab', 3),
      requestedBy: 'suzuki',
      stage: 'from',
    });
    expect(call(stageLine, r, ME)).toBe(
      'いま: 「防災テックの会」で賛否を集めています（まだ「まちの実証実験ラボ」には届いていません）',
    );
  });

  it('PG-7: 段階 from・相手がピア →「まだ佐藤 花子さんには届いていません」、相手があなた →「まだあなたには届いていません」（改善候補1）（PG-7-33）', () => {
    const toSato = groupRequest({
      from: groupEnd('bousai', 4),
      to: peerEnd('sato'),
      requestedBy: 'suzuki',
      stage: 'from',
    });
    expect(call(stageLine, toSato, ME)).toBe(
      `いま: 「防災テックの会」で賛否を集めています（まだ${NAME.sato}さんには届いていません）`,
    );
    const toMe = groupRequest({ from: groupEnd('kodomo', 4), to: peerEnd('self'), requestedBy: 'sato', stage: 'from' });
    expect(call(stageLine, toMe, ME)).toBe(
      'いま: 「子どもの居場所づくり」で賛否を集めています（まだあなたには届いていません）',
    );
  });

  it('PG-7: 段階 to・相手がグループ →「いま: 「まちの実証実験ラボ」で賛否を集めています」、相手がピア →「いま: 佐藤 花子さんの返事を待っています」（PG-7-33）', () => {
    const toLab = groupRequest({ from: groupEnd('bousai', 4), to: groupEnd('lab', 3), requestedBy: 'suzuki' });
    expect(call(stageLine, toLab, ME)).toBe('いま: 「まちの実証実験ラボ」で賛否を集めています');
    const toSato = groupRequest({ from: groupEnd('bousai', 4), to: peerEnd('sato'), requestedBy: 'suzuki' });
    expect(call(stageLine, toSato, ME)).toBe(`いま: ${NAME.sato}さんの返事を待っています`);
  });
});

/** 防災テックの会（4人・決まるのに 3人）あての、佐藤 花子からの返事待ちの申請（段階 to） */
function toBousai(
  votes: { approvals: number; rejections: number },
  extra: Partial<Parameters<typeof groupRequest>[0]> = {},
) {
  return groupRequest({
    from: peerEnd('sato'),
    to: groupEnd('bousai', 4),
    requestedBy: 'sato',
    votes: { memberCount: 4, majority: 3, ...votes },
    ...extra,
  });
}

function lines(request: GroupRequestFixture): string {
  return (call(voteLines, request, ME) as string[]).join('\n');
}

describe('voteLines（connections.md §5。PG-7-32・PG-7-33）', () => {
  it('PG-7: 側がグループ → 側「「防災テックの会」のメンバーの賛否」と数「賛成 2・反対 0（メンバー 4人）」（PG-7-32）', () => {
    const out = call(voteLines, toBousai({ approvals: 2, rejections: 0 }), ME) as string[];
    expect(out[0]).toBe('「防災テックの会」のメンバーの賛否');
    expect(out[1]).toBe('賛成 2・反対 0（メンバー 4人）');
  });

  it('PG-7: メンバー 4人・賛成 2・反対 0 →「3人が賛成すると成立します（あと 1人）。」と「半数の賛成では成立しません。」。反対は残り 2人で 3人に届かないので反対の文は無い（PG-7-32）', () => {
    const t = lines(toBousai({ approvals: 2, rejections: 0 }));
    expect(t).toContain('3人が賛成すると成立します（あと 1人）。');
    expect(t).toContain('半数の賛成では成立しません。');
    expect(t).not.toContain('3人が反対すると');
  });

  it('PG-7: メンバー 4人・賛成 0・反対 0 →「3人が賛成すると成立します（あと 3人）。」と「3人が反対すると成立しません。」（PG-7-32）', () => {
    const t = lines(toBousai({ approvals: 0, rejections: 0 }));
    expect(t).toContain('3人が賛成すると成立します（あと 3人）。');
    expect(t).toContain('3人が反対すると成立しません。');
    expect(t).not.toContain('半数の');
  });

  it('PG-7: 片側が届かない形 — メンバー 4人・賛成 1・反対 2 →「今のメンバーでは、賛成で成立することはありません。」があり「（あと 2人）」が無い。反対の文はある（PG-7-32）', () => {
    const t = lines(toBousai({ approvals: 1, rejections: 2 }));
    expect(t).toContain('今のメンバーでは、賛成で成立することはありません。');
    expect(t).not.toContain('（あと 2人）');
    expect(t).toContain('3人が反対すると成立しません。');
  });

  it('PG-7: 片側が届かない形 — メンバー 4人・賛成 0・反対 2 → 賛成側の「あと N人」が無い（残り 2人で 3人に届かない）（PG-7-32）', () => {
    const t = lines(toBousai({ approvals: 0, rejections: 2 }));
    expect(t).not.toMatch(/賛成すると成立します（あと/);
    expect(t).toContain('今のメンバーでは、賛成で成立することはありません。');
  });

  it('PG-7: 全員が賛否を済ませた形 — メンバー 4人・賛成 2・反対 2 →「今は決まりません。」の文があり、「あと」の文と「半数の賛成では」の文が無い（デザインレビュー C1 指摘1）（PG-7-32・PG-7-33）', () => {
    const t = lines(toBousai({ approvals: 2, rejections: 2 }));
    expect(t).toContain('全員が賛否を済ませましたが、賛成・反対のどちらも半数を超えなかったため、今は決まりません。');
    expect(t).not.toContain('あと');
    expect(t).not.toContain('半数の賛成では');
    // 申請したのは佐藤 花子（自分ではない）ので、取り消しの案内は出ない
    expect(t).not.toContain('取り消して、申請し直せます。');
  });

  it('PG-7: 全員が賛否を済ませた形で、申請した人（requestedBy）が自分 →「取り消して、申請し直せます。」が続く（PG-7-32・PG-7-33）', () => {
    const mine = groupRequest({
      from: peerEnd('self'),
      to: groupEnd('bousai', 4),
      requestedBy: 'self',
      votes: { memberCount: 4, majority: 3, approvals: 2, rejections: 2 },
    });
    expect(lines(mine)).toContain('取り消して、申請し直せます。');
  });

  it('PG-7: 段階 from →「3人が賛成すると相手に届きます（あと 1人）。」「半数の賛成では相手に届きません。」（PG-7-33）', () => {
    const r = groupRequest({
      from: groupEnd('bousai', 4),
      to: groupEnd('lab', 3),
      requestedBy: 'suzuki',
      stage: 'from',
      votes: { memberCount: 4, majority: 3, approvals: 2, rejections: 0 },
    });
    const t = lines(r);
    expect(t).toContain('3人が賛成すると相手に届きます（あと 1人）。');
    expect(t).toContain('半数の賛成では相手に届きません。');
  });

  it('PG-7: 段階 from で賛成が届かない →「今のメンバーでは、賛成で相手に届くことはありません。」（PG-7-33）', () => {
    const r = groupRequest({
      from: groupEnd('bousai', 4),
      to: groupEnd('lab', 3),
      requestedBy: 'suzuki',
      stage: 'from',
      votes: { memberCount: 4, majority: 3, approvals: 1, rejections: 2 },
    });
    expect(lines(r)).toContain('今のメンバーでは、賛成で相手に届くことはありません。');
  });

  it('PG-7: 側がピア（段階 to・相手が佐藤 花子）→ 数の行を出さず「佐藤 花子さんの返事を待っています。」。ピアがあなたなら出さない（PG-7-32）', () => {
    const toSato = groupRequest({ from: groupEnd('bousai', 4), to: peerEnd('sato'), requestedBy: 'suzuki' });
    const t = lines(toSato);
    expect(t).toContain(`${NAME.sato}さんの返事を待っています。`);
    expect(t).not.toMatch(/賛成 \d・反対 \d/);
    const toMe = groupRequest({
      from: groupEnd('kodomo', 4),
      to: peerEnd('self'),
      requestedBy: 'sato',
      votes: { canVote: true },
    });
    expect(lines(toMe)).not.toContain('返事を待っています');
  });

  it('PG-7: myVote が approve →「あなたは賛成しました。」、reject →「あなたは反対しました。」（PG-7-32）', () => {
    expect(
      lines(
        toBousai(
          { approvals: 1, rejections: 0 },
          { votes: { memberCount: 4, majority: 3, approvals: 1, rejections: 0, myVote: 'approve' } },
        ),
      ),
    ).toContain('あなたは賛成しました。');
    expect(
      lines(
        toBousai(
          { approvals: 0, rejections: 1 },
          { votes: { memberCount: 4, majority: 3, approvals: 0, rejections: 1, myVote: 'reject' } },
        ),
      ),
    ).toContain('あなたは反対しました。');
  });

  // Sprint 4 で読み替え（sprint-4.md の読み替えの表 FB3-3。notifications.md §9.1）: 終わった申請は、側がグループで
  // accepted・declined なら [見出し, 決まった時の数] を返し、それ以外（cancelled・側がピア）は何も返さない（見出しだけを返さない）
  it('PG-7: 終わった申請（accepted・declined・cancelled）は「（メンバー N人）」の数・要る人数・あなたの賛否の行を出さない（PG-7-33 を FB3-3-20 で読み替え）', () => {
    for (const status of ['accepted', 'declined', 'cancelled'] as const) {
      const t = lines(
        toBousai(
          { approvals: 3, rejections: 0 },
          { status, votes: { memberCount: 4, majority: 3, approvals: 3, rejections: 0, myVote: 'approve' } },
        ),
      );
      expect(t, status).not.toMatch(/（メンバー \d+人）/);
      expect(t, status).not.toContain('あと');
      expect(t, status).not.toContain('あなたは賛成しました。');
    }
  });
});

describe('needToDecide（connections.md §9）', () => {
  it('PG-7: Math.floor(n / 2) + 1（1→1、2→2、3→2、4→3、5→3）（PG-7-30）', () => {
    expect([1, 2, 3, 4, 5].map((n) => needToDecide(n))).toEqual([1, 2, 2, 3, 3]);
  });
});

describe('voteLines の終わった申請（notifications.md §9.1。FB3-3-20）', () => {
  it('FB3-3: accepted・側がグループ（段階 to）→ ちょうど [「「防災テックの会」のメンバーの賛否」, 「決まった時: 賛成 3・反対 0」]（FB3-3-20）', () => {
    const r = toBousai(
      { approvals: 3, rejections: 0 },
      { status: 'accepted', votes: { memberCount: 4, majority: 3, approvals: 3, rejections: 0 } },
    );
    expect(call(voteLines, r, ME)).toEqual(['「防災テックの会」のメンバーの賛否', '決まった時: 賛成 3・反対 0']);
  });

  it('FB3-3: declined・側がグループ（段階 to で反対が半数を超えた）→ [見出し, 「決まった時: 賛成 1・反対 3」]（FB3-3-20）', () => {
    const r = toBousai(
      { approvals: 1, rejections: 3 },
      { status: 'declined', votes: { memberCount: 4, majority: 3, approvals: 1, rejections: 3 } },
    );
    expect(call(voteLines, r, ME)).toEqual(['「防災テックの会」のメンバーの賛否', '決まった時: 賛成 1・反対 3']);
  });

  it('FB3-3: declined・申請する側の段階（side from）→ 申請する側のグループの見出しと「決まった時: 賛成 1・反対 3」（FB3-3-20）', () => {
    const r = groupRequest({
      from: groupEnd('bousai', 4),
      to: groupEnd('lab', 3),
      requestedBy: 'suzuki',
      stage: 'from',
      status: 'declined',
      votes: { memberCount: 4, majority: 3, approvals: 1, rejections: 3 },
    });
    expect(call(voteLines, r, ME)).toEqual(['「防災テックの会」のメンバーの賛否', '決まった時: 賛成 1・反対 3']);
  });

  it('FB3-3: 決まった後にメンバーが増えた votes（memberCount 5・majority 3）でも「メンバー」「5人」を出さない（B13）（FB3-3-20）', () => {
    const r = toBousai(
      { approvals: 3, rejections: 0 },
      { status: 'accepted', votes: { memberCount: 5, majority: 3, approvals: 3, rejections: 0 } },
    );
    const t = lines(r);
    expect(t).toContain('決まった時: 賛成 3・反対 0');
    expect(t).not.toContain('5人');
    expect(t.replace('のメンバーの賛否', '')).not.toContain('メンバー');
  });

  it('FB3-3: cancelled → 見出しも数も出さない（空の配列）（FB3-3-20）', () => {
    const r = toBousai({ approvals: 1, rejections: 0 }, { status: 'cancelled' });
    expect(call(voteLines, r, ME)).toEqual([]);
  });

  it('FB3-3: 側がピア（相手が佐藤 花子で承認・辞退した）→ 何も出さない（FB3-3-20）', () => {
    for (const status of ['accepted', 'declined'] as const) {
      const r = groupRequest({ from: groupEnd('bousai', 4), to: peerEnd('sato'), requestedBy: 'suzuki', status });
      expect(call(voteLines, r, ME), status).toEqual([]);
    }
  });

  it('FB3-3: withMyVote: false（お知らせ）でも同じ2行（FB3-3-20）', () => {
    const r = toBousai(
      { approvals: 3, rejections: 0 },
      { status: 'accepted', votes: { memberCount: 4, majority: 3, approvals: 3, rejections: 0, myVote: 'approve' } },
    );
    expect(call(voteLines, r, ME, { withMyVote: false })).toEqual([
      '「防災テックの会」のメンバーの賛否',
      '決まった時: 賛成 3・反対 0',
    ]);
  });
});
