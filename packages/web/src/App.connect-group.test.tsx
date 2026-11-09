// ピアグループが関わる接続の申請の画面のテスト（グループの詳細の「つながる」の欄・「ピアグループとして申請する」・「接続の申請」の一覧）。
// 受入条件 PG-7-30・PG-7-31・PG-7-32（賛否の数の行の画面の部分）・PG-7-33・PG-7-37
// 画面仕様: docs/design/ui/connections.md §3・§4・§5・§6、peer-group.md §7.1・§7.6・§7.7
// グループの詳細の応答は test/fixtures.ts の groupDetail に connectionRequests を入れて作る
import { cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiError, json, stubMatchMedia } from './test/fake-api';
import {
  GROUP_BOUSAI,
  GROUP_ID,
  GROUP_KODOMO,
  GROUP_NAME,
  GROUP_REQUEST_ID,
  ID,
  ME,
  NAME,
  PATH,
  PATH2,
  PATH3,
  type GroupDetailFixture,
  type GroupRequestFixture,
  detailWith,
  groupEnd,
  groupRequest,
  installLoggedInWithGroups,
  peerEnd,
} from './test/fixtures';
import { resetCreated } from './test/cy-registry';
import {
  connectAlertText,
  connectButton,
  connectResult,
  connectStateText,
  findConnectButton,
  mustConnectSection,
  requestCards,
  requestListHeading,
} from './test/connect-screen';
import { badgeText, findDetailHeading, selectGroupFromList, settle } from './test/groups-screen';
import { detailPane, findDetailName, openMain, selectFromList, text } from './test/screen';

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

const BOUSAI_SUMMARY = { id: GROUP_ID.bousai, name: GROUP_NAME.bousai, memberCount: 2 };
const KODOMO_SUMMARY = { id: GROUP_ID.kodomo, name: GROUP_NAME.kodomo, memberCount: 2 };
const LAB_SUMMARY = { id: GROUP_ID.lab, name: GROUP_NAME.lab, memberCount: 3 };

/** グループの詳細を差し替えて、図の一覧から開く */
async function openGroup(key: 'bousai' | 'kodomo', detail: GroupDetailFixture) {
  const api = installLoggedInWithGroups();
  api.on(PATH2.group(GROUP_ID[key]), json(200, detail));
  await openMain();
  await selectGroupFromList(GROUP_NAME[key]);
  await findDetailHeading(GROUP_NAME[key]);
  return api;
}

function kodomoWith(extra: Partial<GroupDetailFixture> = {}, rel: Partial<GroupDetailFixture['relationToMe']> = {}) {
  return { ...GROUP_KODOMO, ...extra, relationToMe: { ...GROUP_KODOMO.relationToMe, ...rel } };
}

function bousaiWith(extra: Partial<GroupDetailFixture> = {}) {
  return { ...GROUP_BOUSAI, ...extra };
}

/** 両端の名前を含む項目 */
function cardOf(...names: string[]): HTMLElement {
  const found = requestCards().filter((li) =>
    names.every((n) => text(li.querySelector('.request-card__title')).includes(n)),
  );
  if (found.length !== 1) throw new Error(`項目（${names.join('・')}）が ${found.length} 件`);
  return found[0]!;
}

describe('グループの詳細の「つながる」の欄（connections.md §3.1・§3.2。PG-7-30）', () => {
  it('PG-7: isMember false・connected false・あなたとの返事待ちの申請が無い →「このピアグループに接続を申請する」がある。欄は名前のすぐ下（PG-7-30）', async () => {
    await openGroup('kodomo', kodomoWith());
    const btn = await findConnectButton('このピアグループに接続を申請する');
    expect(btn.getAttribute('aria-expanded')).toBe('false');
    expect(connectButton('ピアグループとして申請する')).not.toBeNull();
  });

  it('PG-7: 開くと説明「申請すると、このピアグループのメンバー（2人）に届き、メンバーが1人ずつ賛成か反対を選びます。2人が賛成すると接続が成立します。」とメッセージの欄。送ると POST /group-connection-requests が toGroupId とメッセージで1回（PG-7-30）', async () => {
    const api = await openGroup('kodomo', kodomoWith());
    const created = groupRequest({
      id: GROUP_REQUEST_ID.a,
      from: peerEnd('self'),
      to: groupEnd('kodomo', 2),
      requestedBy: 'self',
      message: 'よろしく',
    });
    api.on(PATH3.groupRequest, json(201, created));
    fireEvent.click(await findConnectButton('このピアグループに接続を申請する'));
    await waitFor(() =>
      expect(text(mustConnectSection())).toContain(
        '申請すると、このピアグループのメンバー（2人）に届き、メンバーが1人ずつ賛成か反対を選びます。2人が賛成すると接続が成立します。',
      ),
    );
    const box = within(mustConnectSection()).getByLabelText(/^メッセージ/);
    fireEvent.change(box, { target: { value: 'よろしく' } });
    fireEvent.click(within(mustConnectSection()).getByRole('button', { name: '申請を送る' }));
    await waitFor(() => expect(api.callsOf(PATH3.groupRequest)).toHaveLength(1));
    expect(api.callsOf(PATH3.groupRequest)[0]!.body).toEqual({ toGroupId: GROUP_ID.kodomo, message: 'よろしく' });
  });

  it('PG-7: 201 の後、申請中（賛否の数が分かる）になる — 応答を「接続の申請」の一覧の先頭に足し（GET /peer-groups/{id} を呼ばない）、欄は申請中の文、結果の文にフォーカス（PG-7-30・PG-7-33）', async () => {
    const api = await openGroup('kodomo', kodomoWith());
    api.on(
      PATH3.groupRequest,
      json(201, groupRequest({ from: peerEnd('self'), to: groupEnd('kodomo', 2), requestedBy: 'self' })),
    );
    fireEvent.click(await findConnectButton('このピアグループに接続を申請する'));
    fireEvent.click(await within(mustConnectSection()).findByRole('button', { name: '申請を送る' }));
    await waitFor(() => expect(requestCards()).toHaveLength(1));
    expect(text(requestCards()[0])).toContain('賛成 0・反対 0（メンバー 2人）');
    expect(connectStateText()).toContain('このピアグループに、接続を申請しています（返事待ち）。');
    expect(text(connectResult())).toBe('接続を申請しました。メンバーの賛否は下の「接続の申請」で見られます。');
    expect(document.activeElement).toBe(connectResult());
    expect(api.callsOf(PATH2.group(GROUP_ID.kodomo))).toHaveLength(1);
    expect(requestListHeading()).toBe('接続の申請（返事待ち 1件）');
  });

  it('PG-7: connected true →「あなたとこのピアグループは接続しています。」、あなたとしての申請の操作は無く、「ピアグループとして申請する」は残る（PG-7-30）', async () => {
    await openGroup('kodomo', kodomoWith({}, { connected: true }));
    await findConnectButton('ピアグループとして申請する');
    expect(connectStateText()).toBe('あなたとこのピアグループは接続しています。');
    expect(connectButton('このピアグループに接続を申請する')).toBeNull();
  });

  it('PG-7: isMember true → あなたとしての申請の操作は無い（「ピアグループとして申請する」だけ）（PG-7-30）', async () => {
    await openGroup('bousai', bousaiWith());
    await findConnectButton('ピアグループとして申請する');
    expect(connectButton('このピアグループに接続を申請する')).toBeNull();
  });

  it('PG-7: あなたとこのグループの返事待ちの申請が connectionRequests にある → 申請の操作は無く、申請中と分かる（PG-7-30）', async () => {
    const mine = groupRequest({ from: peerEnd('self'), to: groupEnd('kodomo', 2), requestedBy: 'self' });
    await openGroup('kodomo', kodomoWith({ connectionRequests: [mine] }));
    await waitFor(() => expect(connectStateText()).toContain('このピアグループに、接続を申請しています（返事待ち）。'));
    expect(connectButton('このピアグループに接続を申請する')).toBeNull();
  });

  it('PG-7: このグループからあなたへの申請が段階 from → 「まだあなたには届いていません」と分かり、返事の操作は無い（PG-7-30・PG-7-33）', async () => {
    const notYet = groupRequest({
      from: groupEnd('kodomo', 2),
      to: peerEnd('self'),
      requestedBy: 'sato',
      stage: 'from',
      votes: { approvals: 1 },
    });
    await openGroup('kodomo', kodomoWith({ connectionRequests: [notYet] }));
    await waitFor(() => expect(connectStateText()).toContain('まだあなたには届いていません'));
    expect(text(requestCards()[0])).toContain('まだあなたには届いていません');
    expect(within(requestCards()[0]!).queryByRole('button', { name: /承認する|賛成する/ })).toBeNull();
  });

  it('PG-7: 409 REQUEST_ALREADY_PENDING → message を表示し、グループの詳細を取り直す（PG-7-30）', async () => {
    const api = await openGroup('kodomo', kodomoWith());
    api.on(PATH3.groupRequest, apiError(409, 'REQUEST_ALREADY_PENDING', 'この相手との申請が返事を待っています'));
    fireEvent.click(await findConnectButton('このピアグループに接続を申請する'));
    fireEvent.click(await within(mustConnectSection()).findByRole('button', { name: '申請を送る' }));
    await waitFor(() => expect(connectAlertText()).toContain('この相手との申請が返事を待っています'));
    await waitFor(() => expect(api.callsOf(PATH2.group(GROUP_ID.kodomo))).toHaveLength(2));
  });

  it('PG-7: 409 ALREADY_CONNECTED → message を表示する（PG-7-30）', async () => {
    const api = await openGroup('kodomo', kodomoWith());
    api.on(PATH3.groupRequest, apiError(409, 'ALREADY_CONNECTED', 'すでにつながっています'));
    fireEvent.click(await findConnectButton('このピアグループに接続を申請する'));
    fireEvent.click(await within(mustConnectSection()).findByRole('button', { name: '申請を送る' }));
    await waitFor(() => expect(connectAlertText()).toContain('すでにつながっています'));
  });
});

describe('「ピアグループとして申請する」（connections.md §4。PG-7-31）', () => {
  /** 佐藤 花子（入っているグループ: kodomo・lab）の詳細を開き、自分の詳細（groups）を差し替える */
  async function openSatoAsGroup(myGroups: { id: string; name: string; memberCount: number }[]) {
    const api = installLoggedInWithGroups();
    api.on(PATH.detail('sato'), json(200, detailWith('sato', { groups: [KODOMO_SUMMARY, LAB_SUMMARY] })));
    api.on(PATH.detail('self'), json(200, detailWith('self', { groups: myGroups })));
    await openMain();
    await selectFromList('sato');
    await findDetailName('sato');
    return api;
  }

  it('PG-7: 相手（ピア）の詳細に「ピアグループとして申請する」がある → 押すと GET /peers/<自分> を1回呼び、その groups から選べる。相手が入っているグループは選べない（PG-7-31）', async () => {
    const api = await openSatoAsGroup([BOUSAI_SUMMARY, LAB_SUMMARY]);
    const before = api.callsOf(PATH.detail('self')).length;
    fireEvent.click(await findConnectButton('ピアグループとして申請する'));
    const radios = await within(mustConnectSection()).findAllByRole('radio');
    expect(api.callsOf(PATH.detail('self')).length).toBe(before + 1);
    expect(
      radios.map((r) => (r.closest('label') ? text(r.closest('label')) : (r.getAttribute('aria-label') ?? ''))),
    ).toEqual([expect.stringContaining(GROUP_NAME.bousai)]);
    expect((radios[0] as HTMLInputElement).checked).toBe(true);
    expect(text(mustConnectSection())).toContain('あなたの賛成を1人と数え、2人が賛成すると相手に届きます。');
  });

  it('PG-7: 選んで送ると POST /group-connection-requests が fromGroupId と toPeerId で1回。成功後、申請する側の賛否を集めていること（段階 from・あと何人）が分かる（PG-7-31）', async () => {
    const api = await openSatoAsGroup([BOUSAI_SUMMARY]);
    api.on(
      PATH3.groupRequest,
      json(
        201,
        groupRequest({
          from: groupEnd('bousai', 2),
          to: peerEnd('sato'),
          requestedBy: 'self',
          stage: 'from',
          votes: { approvals: 1, myVote: 'approve' },
        }),
      ),
    );
    fireEvent.click(await findConnectButton('ピアグループとして申請する'));
    await within(mustConnectSection()).findAllByRole('radio');
    fireEvent.click(within(mustConnectSection()).getByRole('button', { name: 'グループとして申請を送る' }));
    await waitFor(() => expect(api.callsOf(PATH3.groupRequest)).toHaveLength(1));
    const body = api.callsOf(PATH3.groupRequest)[0]!.body as Record<string, unknown>;
    expect(body.fromGroupId).toBe(GROUP_ID.bousai);
    expect(body.toPeerId).toBe(ID.sato);
    expect(body).not.toHaveProperty('toGroupId');
    await waitFor(() =>
      expect(text(connectResult())).toContain(
        `ピアグループ「${GROUP_NAME.bousai}」として申請しました。今は「${GROUP_NAME.bousai}」のメンバーの賛否を集めています。`,
      ),
    );
    expect(text(connectResult())).toContain('（あと 1人）');
    expect(document.activeElement).toBe(connectResult());
  });

  it('PG-7: 相手がグループの時は、相手のグループ自身と、相手の connectionRequests にそのグループとの返事待ちの申請があるグループを選べない。送ると toGroupId で呼ぶ（PG-7-31）', async () => {
    const pending = groupRequest({
      id: GROUP_REQUEST_ID.b,
      from: groupEnd('lab', 3),
      to: groupEnd('kodomo', 2),
      requestedBy: 'self',
      stage: 'from',
    });
    const api = await openGroup('kodomo', kodomoWith({ connectionRequests: [pending] }));
    api.on(
      PATH.detail('self'),
      json(200, detailWith('self', { groups: [BOUSAI_SUMMARY, KODOMO_SUMMARY, LAB_SUMMARY] })),
    );
    api.on(
      PATH3.groupRequest,
      json(
        201,
        groupRequest({
          id: GROUP_REQUEST_ID.c,
          from: groupEnd('bousai', 2),
          to: groupEnd('kodomo', 2),
          requestedBy: 'self',
          stage: 'from',
          votes: { approvals: 1 },
        }),
      ),
    );
    fireEvent.click(await findConnectButton('ピアグループとして申請する'));
    const radios = await within(mustConnectSection()).findAllByRole('radio');
    expect(radios).toHaveLength(1);
    expect(text(radios[0]!.closest('label'))).toContain(GROUP_NAME.bousai);
    fireEvent.click(within(mustConnectSection()).getByRole('button', { name: 'グループとして申請を送る' }));
    await waitFor(() => expect(api.callsOf(PATH3.groupRequest)).toHaveLength(1));
    const body = api.callsOf(PATH3.groupRequest)[0]!.body as Record<string, unknown>;
    expect(body).toMatchObject({ fromGroupId: GROUP_ID.bousai, toGroupId: GROUP_ID.kodomo });
    expect(body).not.toHaveProperty('toPeerId');
  });

  it('PG-7: どのグループにも入っていない → 送る操作が無く、理由「あなたはまだどのピアグループにも入っていません。…」が文字で分かる（PG-7-31）', async () => {
    await openSatoAsGroup([]);
    fireEvent.click(await findConnectButton('ピアグループとして申請する'));
    await waitFor(() =>
      expect(text(mustConnectSection())).toContain('あなたはまだどのピアグループにも入っていません。'),
    );
    expect(within(mustConnectSection()).queryByRole('button', { name: 'グループとして申請を送る' })).toBeNull();
    expect(within(mustConnectSection()).queryAllByRole('radio')).toHaveLength(0);
  });

  it('PG-7: 入っているが選べるグループが無い（全部が相手の入っているグループ）→ 送る操作が無く、「申請する側に選べるピアグループがありません」が分かる（PG-7-31）', async () => {
    await openSatoAsGroup([KODOMO_SUMMARY]);
    fireEvent.click(await findConnectButton('ピアグループとして申請する'));
    await waitFor(() => expect(text(mustConnectSection())).toContain('申請する側に選べるピアグループがありません'));
    expect(within(mustConnectSection()).queryByRole('button', { name: 'グループとして申請を送る' })).toBeNull();
  });
});

describe('「接続の申請」の一覧（connections.md §6.1。PG-7-33・PG-7-32）', () => {
  /** 防災テックの会（自分・鈴木 一郎の2人。自分はメンバー）の返事待ちの申請3件 */
  function bousaiRequests(): GroupRequestFixture[] {
    return [
      // A: 佐藤 花子 → 防災テックの会（段階 to。鈴木 一郎が賛成済み。自分は賛否できる）
      groupRequest({
        id: GROUP_REQUEST_ID.a,
        from: peerEnd('sato'),
        to: groupEnd('bousai', 2),
        requestedBy: 'sato',
        message: '防災の勉強会を一緒に',
        votes: { approvals: 1, canVote: true },
      }),
      // B: 防災テックの会 → まちの実証実験ラボ（段階 from。鈴木 一郎が申請。自分は賛否できる）
      groupRequest({
        id: GROUP_REQUEST_ID.b,
        from: groupEnd('bousai', 2),
        to: groupEnd('lab', 3),
        requestedBy: 'suzuki',
        stage: 'from',
        votes: { approvals: 1, canVote: true },
      }),
      // C: 防災テックの会 → 木村 五郎（段階 from。自分が申請して賛成済み）
      groupRequest({
        id: GROUP_REQUEST_ID.c,
        from: groupEnd('bousai', 2),
        to: peerEnd('kimura'),
        requestedBy: 'self',
        stage: 'from',
        votes: { approvals: 1, myVote: 'approve' },
      }),
    ];
  }

  it('PG-7: 返事待ちの申請ごとに両端の名前・段階・賛否の数が出る。見出しは「接続の申請（返事待ち 3件）」（PG-7-33）', async () => {
    await openGroup('bousai', bousaiWith({ connectionRequests: bousaiRequests() }));
    await waitFor(() => expect(requestCards()).toHaveLength(3));
    expect(requestListHeading()).toBe('接続の申請（返事待ち 3件）');
    const a = cardOf(NAME.sato, GROUP_NAME.bousai);
    expect(text(a)).toContain('防災の勉強会を一緒に');
    expect(text(a)).toContain('賛成 1・反対 0（メンバー 2人）');
    expect(text(a)).toContain(`いま: 「${GROUP_NAME.bousai}」で賛否を集めています`);
    const b = cardOf(GROUP_NAME.bousai, GROUP_NAME.lab);
    expect(text(b)).toContain(
      `いま: 「${GROUP_NAME.bousai}」で賛否を集めています（まだ「${GROUP_NAME.lab}」には届いていません）`,
    );
    expect(text(b)).toContain(`${NAME.suzuki}さんが申請`);
    const c = cardOf(GROUP_NAME.bousai, NAME.kimura);
    expect(text(c)).toContain('あなたが申請');
    expect(text(c)).toContain('あなたは賛成しました。');
  });

  it('PG-7: canVote が true の申請にだけ「賛成する」「反対する」がある（PG-7-33）', async () => {
    await openGroup('bousai', bousaiWith({ connectionRequests: bousaiRequests() }));
    await waitFor(() => expect(requestCards()).toHaveLength(3));
    for (const card of [cardOf(NAME.sato, GROUP_NAME.bousai), cardOf(GROUP_NAME.bousai, GROUP_NAME.lab)]) {
      expect(within(card).getByRole('button', { name: '賛成する' })).toBeTruthy();
      expect(within(card).getByRole('button', { name: '反対する' })).toBeTruthy();
    }
    expect(within(cardOf(GROUP_NAME.bousai, NAME.kimura)).queryByRole('button', { name: '賛成する' })).toBeNull();
  });

  it('PG-7: 自分が申請した人（requestedBy が自分）の申請にだけ「申請を取り消す」があり、申請する側のほかのメンバー・相手側には無い（ADR 0010 末尾の2）（PG-7-33）', async () => {
    await openGroup('bousai', bousaiWith({ connectionRequests: bousaiRequests() }));
    await waitFor(() => expect(requestCards()).toHaveLength(3));
    expect(within(cardOf(GROUP_NAME.bousai, NAME.kimura)).getByRole('button', { name: '申請を取り消す' })).toBeTruthy();
    expect(
      within(cardOf(GROUP_NAME.bousai, GROUP_NAME.lab)).queryByRole('button', { name: '申請を取り消す' }),
    ).toBeNull();
    expect(within(cardOf(NAME.sato, GROUP_NAME.bousai)).queryByRole('button', { name: '申請を取り消す' })).toBeNull();
  });

  it('PG-7: 全員が賛否を済ませても決まらない時（メンバー 4人・賛成 2・反対 2）は「今は決まりません」の文が出て「あと N人」が出ない（PG-7-32・PG-7-33）', async () => {
    const stuck = groupRequest({
      from: peerEnd('self'),
      to: groupEnd('kodomo', 4),
      requestedBy: 'self',
      votes: { memberCount: 4, majority: 3, approvals: 2, rejections: 2 },
    });
    await openGroup('kodomo', kodomoWith({ connectionRequests: [stuck], memberCount: 4 }));
    await waitFor(() => expect(requestCards()).toHaveLength(1));
    const t = text(requestCards()[0]);
    expect(t).toContain('全員が賛否を済ませましたが、賛成・反対のどちらも半数を超えなかったため、今は決まりません。');
    expect(t).toContain('取り消して、申請し直せます。');
    expect(t).not.toContain('あと');
  });

  it('PG-7: 0件の時は「返事待ちの接続の申請はありません。」（connections.md §6.1）（PG-7-33）', async () => {
    await openGroup('bousai', bousaiWith({ connectionRequests: [] }));
    await waitFor(() => expect(text(detailPane())).toContain('返事待ちの接続の申請はありません。'));
  });

  it('PG-7: 「賛成する」→ approve が1回。200（まだ返事待ち）→ 応答で項目の賛否の数・あなたの賛否が替わり、ボタンが消え、結果の文「賛成しました。」にフォーカス。GET /peer-groups/{id} を呼ばず、GET /me で件数を直す（PG-7-33）', async () => {
    const reqs = bousaiRequests();
    const api = await openGroup('bousai', bousaiWith({ connectionRequests: reqs }));
    api.on(PATH.me, json(200, { ...ME, unreadNotificationCount: 6 }));
    api.on(
      PATH3.approve(GROUP_REQUEST_ID.b),
      json(200, {
        ...reqs[1]!,
        votes: { ...reqs[1]!.votes, memberCount: 3, majority: 2, approvals: 1, myVote: 'approve', canVote: false },
      }),
    );
    await waitFor(() => expect(requestCards()).toHaveLength(3));
    fireEvent.click(within(cardOf(GROUP_NAME.bousai, GROUP_NAME.lab)).getByRole('button', { name: '賛成する' }));
    await waitFor(() =>
      expect(text(cardOf(GROUP_NAME.bousai, GROUP_NAME.lab).querySelector('.request-card__result'))).toBe(
        '賛成しました。',
      ),
    );
    const b = cardOf(GROUP_NAME.bousai, GROUP_NAME.lab);
    expect(text(b)).toContain('あなたは賛成しました。');
    expect(text(b)).toContain('（メンバー 3人）');
    expect(within(b).queryByRole('button', { name: '賛成する' })).toBeNull();
    expect(document.activeElement).toBe(b.querySelector('.request-card__result'));
    expect(api.callsOf(PATH3.approve(GROUP_REQUEST_ID.b))).toHaveLength(1);
    expect(api.callsOf(PATH2.group(GROUP_ID.bousai))).toHaveLength(1);
    await waitFor(() => expect(badgeText()).toBe('6'));
  });

  it('PG-7: 賛成で accepted → 項目と結果の文「賛成しました。接続が成立しました。」は残り、見出しの返事待ちの件数が1減る。グループの詳細は取り直さず、図を静かに取り直す（PG-7-33）', async () => {
    const reqs = bousaiRequests();
    const api = await openGroup('bousai', bousaiWith({ connectionRequests: reqs }));
    const netBefore = api.callsOf(PATH.network('self')).length;
    api.on(
      PATH3.approve(GROUP_REQUEST_ID.a),
      json(200, {
        ...reqs[0]!,
        status: 'accepted',
        respondedAt: reqs[0]!.createdAt,
        votes: { ...reqs[0]!.votes, approvals: 2, myVote: 'approve', canVote: false },
      }),
    );
    await waitFor(() => expect(requestCards()).toHaveLength(3));
    fireEvent.click(within(cardOf(NAME.sato, GROUP_NAME.bousai)).getByRole('button', { name: '賛成する' }));
    await waitFor(() =>
      expect(text(cardOf(NAME.sato, GROUP_NAME.bousai).querySelector('.request-card__result'))).toBe(
        '賛成しました。接続が成立しました。',
      ),
    );
    expect(requestCards()).toHaveLength(3);
    expect(requestListHeading()).toBe('接続の申請（返事待ち 2件）');
    // Sprint 4 で FB3-3-20（notifications.md §9.1。グループの詳細の終わった申請も同じ2行）に合わせて読み替えた:
    // 終わった申請は「決まった時: 賛成 N・反対 M」を出し、返事待ちの時の数え方（賛成 N・反対 M（メンバー N人））は出さない
    const done = text(cardOf(NAME.sato, GROUP_NAME.bousai));
    expect(done).toContain('決まった時: 賛成 2・反対 0');
    expect(done).not.toContain('（メンバー');
    await waitFor(() => expect(api.callsOf(PATH.network('self')).length).toBe(netBefore + 1));
    expect(api.callsOf(PATH2.group(GROUP_ID.bousai))).toHaveLength(1);
  });

  it('PG-7: 返事待ちが0件で、終わった項目だけが残る時は見出しが「接続の申請（返事待ち 0件）」で、0件の文は出ない（PG-7-33）', async () => {
    const only = bousaiRequests()[0]!;
    const api = await openGroup('bousai', bousaiWith({ connectionRequests: [only] }));
    api.on(
      PATH3.reject(GROUP_REQUEST_ID.a),
      json(200, {
        ...only,
        status: 'declined',
        votes: { ...only.votes, memberCount: 2, rejections: 1, approvals: 1, myVote: 'reject', canVote: false },
      }),
    );
    await waitFor(() => expect(requestCards()).toHaveLength(1));
    fireEvent.click(within(requestCards()[0]!).getByRole('button', { name: '反対する' }));
    await waitFor(() => expect(requestListHeading()).toBe('接続の申請（返事待ち 0件）'));
    expect(text(detailPane())).not.toContain('返事待ちの接続の申請はありません。');
    expect(requestCards()).toHaveLength(1);
  });

  it('PG-7: あなたが端のピア（グループ → あなた、段階 to）で「承認する」→ accepted → 「つながる」の欄が「接続しています」になる（GET /peer-groups/{id} を呼ばない）（PG-7-33）', async () => {
    const toMe = groupRequest({
      from: groupEnd('kodomo', 2),
      to: peerEnd('self'),
      requestedBy: 'sato',
      votes: { memberCount: 1, majority: 1, canVote: true },
    });
    const api = await openGroup('kodomo', kodomoWith({ connectionRequests: [toMe] }));
    api.on(
      PATH3.approve(toMe.id),
      json(200, {
        ...toMe,
        status: 'accepted',
        votes: { ...toMe.votes, approvals: 1, myVote: 'approve', canVote: false },
      }),
    );
    await waitFor(() => expect(requestCards()).toHaveLength(1));
    // 相手がピア（あなた）の時の文言は「承認する」「辞退する」（connections.md §5）
    fireEvent.click(within(requestCards()[0]!).getByRole('button', { name: '承認する' }));
    await waitFor(() => expect(connectStateText()).toBe('あなたとこのピアグループは接続しています。'));
    expect(text(requestCards()[0]!.querySelector('.request-card__result'))).toBe('承認しました。接続が成立しました。');
    expect(api.callsOf(PATH2.group(GROUP_ID.kodomo))).toHaveLength(1);
  });

  it('PG-7: 手元で終わった項目は、その後の一覧の静かな取り直し（ほかの項目の 409 の後）でも残り、結果の文も残る（connections.md §6.2 の最後の行）（PG-7-33）', async () => {
    const reqs = bousaiRequests();
    const api = await openGroup('bousai', bousaiWith({ connectionRequests: reqs }));
    api.on(
      PATH3.approve(GROUP_REQUEST_ID.a),
      json(200, {
        ...reqs[0]!,
        status: 'accepted',
        votes: { ...reqs[0]!.votes, approvals: 2, myVote: 'approve', canVote: false },
      }),
    );
    api.on(
      PATH3.approve(GROUP_REQUEST_ID.b),
      apiError(409, 'ALREADY_VOTED', 'この申請にはすでに賛成または反対をしています'),
    );
    await waitFor(() => expect(requestCards()).toHaveLength(3));
    fireEvent.click(within(cardOf(NAME.sato, GROUP_NAME.bousai)).getByRole('button', { name: '賛成する' }));
    await waitFor(() =>
      expect(text(cardOf(NAME.sato, GROUP_NAME.bousai).querySelector('.request-card__result'))).toContain(
        '接続が成立しました。',
      ),
    );
    // 取り直しの応答は返事待ちだけ（成立した A を含まない）
    const bVoted = { ...reqs[1]!, votes: { ...reqs[1]!.votes, myVote: 'approve' as const, canVote: false } };
    api.on(PATH2.group(GROUP_ID.bousai), json(200, bousaiWith({ connectionRequests: [bVoted, reqs[2]!] })));
    fireEvent.click(within(cardOf(GROUP_NAME.bousai, GROUP_NAME.lab)).getByRole('button', { name: '賛成する' }));
    await waitFor(() => expect(api.callsOf(PATH2.group(GROUP_ID.bousai))).toHaveLength(2));
    await waitFor(() =>
      expect(text(cardOf(GROUP_NAME.bousai, GROUP_NAME.lab))).toContain('この申請にはすでに賛成または反対をしています'),
    );
    expect(text(cardOf(NAME.sato, GROUP_NAME.bousai).querySelector('.request-card__result'))).toContain(
      '接続が成立しました。',
    );
    expect(requestCards()).toHaveLength(3);
  });
});

describe('「接続の申請」の 409 REQUEST_NOT_PENDING（connections.md §6.2。PG-7-37）', () => {
  function single(): GroupRequestFixture {
    return groupRequest({
      id: GROUP_REQUEST_ID.a,
      from: peerEnd('sato'),
      to: groupEnd('bousai', 2),
      requestedBy: 'sato',
      votes: { approvals: 1, canVote: true },
    });
  }

  it('PG-7: 賛成が 409 → 一覧を取り直し、その申請が消えたら、見出しの直後に「この申請はすでに終わっています（成立・不成立・取り消しのどれか）。」が出てフォーカスがそこへ移る。その文は role="status" の中に入らない。消えた項目は足し戻さない（PG-7-37）', async () => {
    const api = await openGroup('bousai', bousaiWith({ connectionRequests: [single()] }));
    api.on(PATH3.approve(GROUP_REQUEST_ID.a), apiError(409, 'REQUEST_NOT_PENDING', 'この申請はすでに終わっています'));
    await waitFor(() => expect(requestCards()).toHaveLength(1));
    api.on(PATH2.group(GROUP_ID.bousai), json(200, bousaiWith({ connectionRequests: [] })));
    fireEvent.click(within(requestCards()[0]!).getByRole('button', { name: '賛成する' }));
    await waitFor(() => expect(api.callsOf(PATH2.group(GROUP_ID.bousai))).toHaveLength(2));
    const note = await waitFor(() => {
      const el = detailPane().querySelector<HTMLElement>('.request-list__note');
      expect(text(el)).toBe('この申請はすでに終わっています（成立・不成立・取り消しのどれか）。');
      return el!;
    });
    await waitFor(() => expect(document.activeElement).toBe(note));
    expect(note.closest('[role="status"]')).toBeNull();
    expect(note.getAttribute('role')).not.toBe('status');
    expect(requestCards()).toHaveLength(0);
  });

  it('PG-7: 取り消し（requestedBy が自分の申請）が 409 で、取り直しの後も残った時は、応答の message がその申請の項目に残り、フォーカスは押したボタンに残る（PG-7-37）', async () => {
    const mine = groupRequest({
      id: GROUP_REQUEST_ID.c,
      from: groupEnd('bousai', 2),
      to: peerEnd('kimura'),
      requestedBy: 'self',
      stage: 'from',
      votes: { approvals: 1, myVote: 'approve' },
    });
    const api = await openGroup('bousai', bousaiWith({ connectionRequests: [mine] }));
    api.on(
      PATH3.groupCancel(GROUP_REQUEST_ID.c),
      apiError(409, 'REQUEST_NOT_PENDING', 'この申請はすでに終わっています'),
    );
    await waitFor(() => expect(requestCards()).toHaveLength(1));
    const btn = within(requestCards()[0]!).getByRole('button', { name: '申請を取り消す' });
    btn.focus();
    fireEvent.click(btn);
    await waitFor(() => expect(api.callsOf(PATH2.group(GROUP_ID.bousai))).toHaveLength(2));
    await waitFor(() =>
      expect(text(requestCards()[0]!.querySelector('.request-card__alert'))).toContain(
        'この申請はすでに終わっています',
      ),
    );
    await settle();
    const again = within(requestCards()[0]!).getByRole('button', { name: '申請を取り消す' });
    expect(document.activeElement).toBe(again);
    expect(text(detailPane().querySelector('.request-list__note'))).toBe('');
  });
});
