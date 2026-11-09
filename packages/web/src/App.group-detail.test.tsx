// ピアグループの詳細と「仲間を誘う」の画面のテスト。受入条件 PG-5-20〜PG-5-22・PG-4-20・PG-4-21
// 画面仕様: docs/design/ui/peer-group.md §3（詳細）・§4（仲間を誘う）、detail-pane.md §0（見出し・フォーカス）、graph.md §2.6.1・§4
import { act, cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ERR, UNREACHABLE_MESSAGE, apiError, deferred, json, stubMatchMedia } from './test/fake-api';
import {
  DETAIL,
  GROUP_BOUSAI,
  GROUP_ID,
  GROUP_NAME,
  ID,
  NAME,
  PATH,
  PATH2,
  installLoggedInWithGroups,
  invitationBody,
} from './test/fixtures';
import { latestCy, resetCreated } from './test/cy-registry';
import {
  alertsText,
  findDetailHeading,
  findInviteRow,
  inviteDetails,
  openInvite,
  selectGroupFromList,
  settle,
  waitForDetailTitle,
} from './test/groups-screen';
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

/** <dl> の項目名（dt）に対応する値（dd）の文字 */
function ddOf(label: string | RegExp): string {
  const dts = [...detailPane().querySelectorAll('dt')];
  const dt = dts.find((d) => (typeof label === 'string' ? text(d) === label : label.test(text(d))));
  if (!dt) throw new Error(`項目「${String(label)}」がありません（${dts.map((d) => text(d)).join('、')}）`);
  return text(dt.nextElementSibling);
}

describe('ピアグループの詳細の表示（PG-5-20）', () => {
  it('PG-5: 図の一覧でグループを選ぶ → GET /peer-groups/<id> を呼び、見出し「ピアグループの詳細」・種類「ピアグループ」・名前・目的（改行を保つ）・インターフェース（種別が文字で分かる）・人数・メンバーの名前・似ている度を出す（PG-5-20）', async () => {
    const api = installLoggedInWithGroups();
    await openMain();
    await selectGroupFromList(GROUP_NAME.bousai);
    await waitFor(() => expect(api.callsOf(PATH2.group(GROUP_ID.bousai))).toHaveLength(1));
    await waitForDetailTitle('ピアグループの詳細');
    await findDetailHeading(GROUP_NAME.bousai);
    expect(text(detailPane().querySelector('.kind-badge'))).toContain('ピアグループ');
    // 目的は改行を保つ（文字の中に改行が残り、pre-line で表示する）
    const purpose = detailPane().querySelector('.group-purpose');
    expect(purpose?.textContent).toBe(GROUP_BOUSAI.purpose);
    expect(purpose?.textContent).toContain('\n');
    // インターフェースは 思い・技術・活動 の項目名の下
    expect(ddOf('思い')).toContain('技術で社会課題を解きたい');
    expect(ddOf('技術')).toContain('データ分析');
    expect(ddOf('活動')).toContain('防災訓練');
    // 人数とメンバーの名前
    expect(text(detailPane())).toContain('メンバー（2人）');
    expect(within(detailPane()).getByRole('button', { name: new RegExp(`^${NAME.suzuki}`) })).toBeTruthy();
    expect(within(detailPane()).getByRole('button', { name: new RegExp(`^${NAME.self}`) })).toBeTruthy();
    // 自分との関係（メンバーか・似ている度）
    expect(ddOf('メンバー')).toBe('あなたはメンバーです');
    expect(ddOf('似ている度')).toContain('25%');
  });

  it('PG-5: ピアの詳細の「何次か」「共通の知人」「この人のつながりを見る」は出ない（PG-5-20）', async () => {
    installLoggedInWithGroups();
    await openMain();
    await selectGroupFromList(GROUP_NAME.kodomo);
    await findDetailHeading(GROUP_NAME.kodomo);
    expect(text(detailPane())).not.toMatch(/あなたから\d次/);
    expect(text(detailPane())).not.toContain('共通の知人');
    expect(within(detailPane()).queryByRole('button', { name: /つながりを見る$/ })).toBeNull();
    expect(ddOf('メンバー')).toBe('あなたはメンバーではありません');
    expect(ddOf('似ている度')).toContain('0%');
  });

  it('PG-5: ピアの詳細とは見出しと種類の印で見分けられる（ピアは見出し「詳細」・種類「ピア」）（PG-5-20）', async () => {
    installLoggedInWithGroups();
    await openMain();
    await selectFromList('sato');
    await findDetailName('sato');
    await waitForDetailTitle('詳細');
    expect(text(detailPane().querySelector('.kind-badge'))).toBe('ピア');
    await selectGroupFromList(GROUP_NAME.bousai);
    await waitForDetailTitle('ピアグループの詳細');
    await findDetailHeading(GROUP_NAME.bousai);
    expect(text(detailPane().querySelector('.kind-badge'))).toBe('ピアグループ');
  });

  it('PG-5: 今その詳細を出しているグループを選び直しても GET /peer-groups/<id> は呼ばない（PG-5-20）', async () => {
    const api = installLoggedInWithGroups();
    await openMain();
    await selectGroupFromList(GROUP_NAME.bousai);
    await findDetailHeading(GROUP_NAME.bousai);
    await selectGroupFromList(GROUP_NAME.bousai);
    act(() => {
      latestCy().$id(GROUP_ID.bousai).emit('tap');
    });
    await settle();
    expect(api.callsOf(PATH2.group(GROUP_ID.bousai))).toHaveLength(1);
  });

  it('PG-5: 図のグループのノードを押しても GET /peer-groups/<id> を呼んで詳細を開く（PG-5-20・PG-6-23）', async () => {
    const api = installLoggedInWithGroups();
    await openMain();
    await waitFor(() => expect(latestCy().$id(GROUP_ID.kodomo).length).toBe(1));
    act(() => {
      latestCy().$id(GROUP_ID.kodomo).emit('tap');
    });
    await waitFor(() => expect(api.callsOf(PATH2.group(GROUP_ID.kodomo))).toHaveLength(1));
    await findDetailHeading(GROUP_NAME.kodomo);
  });

  it('PG-5: 作った日（createdAt）を日本時間の日付で出し、作った人の名前を出す（自分なら「あなた（名前）」）（PG-5-20・peer-group.md §3.3）', async () => {
    installLoggedInWithGroups();
    await openMain();
    await selectGroupFromList(GROUP_NAME.bousai);
    await findDetailHeading(GROUP_NAME.bousai);
    expect(ddOf('作った日')).toBe('10月26日');
    expect(ddOf('作った人')).toBe(`あなた（${NAME.self}）`);
  });
});

describe('メンバーからピアの詳細へ（PG-5-21）', () => {
  it('PG-5: メンバーの名前を押す → GET /peers/<その id> を呼び、ピアの詳細に切り替わり、フォーカスは見出しへ（PG-5-21）', async () => {
    const api = installLoggedInWithGroups();
    await openMain();
    await selectGroupFromList(GROUP_NAME.bousai);
    await findDetailHeading(GROUP_NAME.bousai);
    fireEvent.click(within(detailPane()).getByRole('button', { name: new RegExp(`^${NAME.suzuki}`) }));
    await waitFor(() => expect(api.callsOf(PATH.detail('suzuki'))).toHaveLength(1));
    await findDetailName('suzuki');
    await waitForDetailTitle('詳細');
    expect(document.activeElement?.id).toBe('detail-title');
  });

  it('PG-5: キーボードだけで、メンバーのボタンへ移って Enter でピアの詳細に切り替わる（PG-5-21）', async () => {
    const user = userEvent.setup();
    const api = installLoggedInWithGroups();
    await openMain();
    await selectGroupFromList(GROUP_NAME.kodomo);
    await findDetailHeading(GROUP_NAME.kodomo);
    const member = within(detailPane()).getByRole('button', { name: new RegExp(`^${NAME.takahashi}`) });
    member.focus();
    expect(document.activeElement).toBe(member);
    await user.keyboard('{Enter}');
    await waitFor(() => expect(api.callsOf(PATH.detail('takahashi'))).toHaveLength(1));
    await findDetailName('takahashi');
  });

  it('PG-5: 作った人・自分のメンバーのボタンには「（作った人・あなた）」が付く（peer-group.md §3.5）（PG-5-21）', async () => {
    installLoggedInWithGroups();
    await openMain();
    await selectGroupFromList(GROUP_NAME.bousai);
    await findDetailHeading(GROUP_NAME.bousai);
    expect(within(detailPane()).getByRole('button', { name: `${NAME.self}（作った人・あなた）` })).toBeTruthy();
  });
});

describe('詳細の取得の失敗と古い応答（PG-5-22）', () => {
  const failures: [string, () => Response | 'unreachable', string][] = [
    [
      '404',
      () => apiError(404, 'PEER_GROUP_NOT_FOUND', '指定されたピアグループが見つかりません'),
      '指定されたピアグループが見つかりません',
    ],
    ['503', () => ERR.dbUnavailable(), 'データベースに接続できません'],
    ['API_UNREACHABLE', () => 'unreachable', UNREACHABLE_MESSAGE],
  ];
  for (const [label, reply, message] of failures) {
    it(`PG-5: GET /peer-groups/<id> が ${label} → 「${message}」を表示し、読み込み中のまま止まらない（PG-5-22）`, async () => {
      const api = installLoggedInWithGroups();
      api.on(PATH2.group(GROUP_ID.bousai), () => reply());
      await openMain();
      await selectGroupFromList(GROUP_NAME.bousai);
      await waitFor(() => expect(text(detailPane())).toContain(message));
      expect(text(detailPane())).not.toContain('詳細を読み込み中…');
      if (label === '404') {
        expect(within(detailPane()).queryByRole('button', { name: 'もう一度読み込む' })).toBeNull();
      } else {
        api.on(PATH2.group(GROUP_ID.bousai), json(200, GROUP_BOUSAI));
        fireEvent.click(within(detailPane()).getByRole('button', { name: 'もう一度読み込む' }));
        await findDetailHeading(GROUP_NAME.bousai);
      }
    });
  }

  it('PG-5: グループ A を選んだ後すぐグループ B を選び、A の応答が後から届いても表示は B（PG-5-22）', async () => {
    const api = installLoggedInWithGroups();
    const slowA = deferred();
    api.on(PATH2.group(GROUP_ID.bousai), () => slowA.promise);
    await openMain();
    await selectGroupFromList(GROUP_NAME.bousai);
    await selectGroupFromList(GROUP_NAME.kodomo);
    await findDetailHeading(GROUP_NAME.kodomo);
    await act(async () => {
      slowA.resolve(json(200, GROUP_BOUSAI));
    });
    await settle();
    expect(within(detailPane()).queryByRole('heading', { level: 3, name: new RegExp(GROUP_NAME.bousai) })).toBeNull();
    await findDetailHeading(GROUP_NAME.kodomo);
  });

  it('PG-5: グループを選んだ後すぐピアを選び、グループの応答が後から届いても表示はピア（PG-5-22）', async () => {
    const api = installLoggedInWithGroups();
    const slow = deferred();
    api.on(PATH2.group(GROUP_ID.bousai), () => slow.promise);
    await openMain();
    await selectGroupFromList(GROUP_NAME.bousai);
    await selectFromList('sato');
    await findDetailName('sato');
    await act(async () => {
      slow.resolve(json(200, GROUP_BOUSAI));
    });
    await settle();
    await findDetailName('sato');
    expect(within(detailPane()).queryByRole('heading', { level: 3, name: new RegExp(GROUP_NAME.bousai) })).toBeNull();
  });

  it('PG-5: ピアを選んだ後すぐグループを選び、ピアの応答が後から届いても表示はグループ（PG-5-22）', async () => {
    const api = installLoggedInWithGroups();
    const slow = deferred();
    api.on(PATH.detail('sato'), () => slow.promise);
    await openMain();
    await selectFromList('sato');
    await selectGroupFromList(GROUP_NAME.kodomo);
    await findDetailHeading(GROUP_NAME.kodomo);
    await act(async () => {
      slow.resolve(json(200, DETAIL.sato));
    });
    await settle();
    await findDetailHeading(GROUP_NAME.kodomo);
    expect(within(detailPane()).queryByRole('heading', { level: 3, name: new RegExp(NAME.sato) })).toBeNull();
  });
});

describe('仲間を誘う（PG-4-20・PG-4-21）', () => {
  it('PG-4: relationToMe.isMember が true のグループの詳細には「仲間を誘う」がある（最初は閉じている）（PG-4-20）', async () => {
    installLoggedInWithGroups();
    await openMain();
    await selectGroupFromList(GROUP_NAME.bousai);
    await findDetailHeading(GROUP_NAME.bousai);
    const d = inviteDetails();
    expect(d).not.toBeNull();
    expect(text(d!.querySelector('summary'))).toBe('仲間を誘う');
    expect(d!.open).toBe(false);
  });

  it('PG-4: 「仲間を誘う」は詳細の最後 — 目的・インターフェース・メンバー・作ったときの後にあり、その後ろに見える部品（見出し・ボタン・一覧）が無い（peer-group.md §3.2・§3.3。サイクル2 で並びを変えた）（PG-4-20）', async () => {
    installLoggedInWithGroups();
    await openMain();
    await selectGroupFromList(GROUP_NAME.bousai);
    await findDetailHeading(GROUP_NAME.bousai);
    const invite = inviteDetails()!;
    expect(invite).not.toBeNull();
    const following = (el: Element | null) =>
      el !== null && (el.compareDocumentPosition(invite) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    const headings = [...detailPane().querySelectorAll('h4')];
    for (const name of ['目的・志', 'インターフェース', 'メンバー', '作ったとき']) {
      const h = headings.find((x) => text(x).startsWith(name)) ?? null;
      expect(h, `見出し「${name}」がありません`).not.toBeNull();
      expect(following(h), `「${name}」が「仲間を誘う」より後にある`).toBe(true);
    }
    expect(following(detailPane().querySelector('ul.member-list'))).toBe(true);
    // 「仲間を誘う」の後ろ（<details> の外）に、見出し・ボタン・一覧が無い
    const after = [...detailPane().querySelectorAll('h3, h4, button, ul, dl')].filter(
      (el) => !invite.contains(el) && (invite.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
    );
    expect(after.map((el) => `${el.tagName} ${text(el)}`)).toEqual([]);
  });

  it('PG-4: isMember が false のグループの詳細には「仲間を誘う」が無い（PG-4-20）', async () => {
    installLoggedInWithGroups();
    await openMain();
    await selectGroupFromList(GROUP_NAME.kodomo);
    await findDetailHeading(GROUP_NAME.kodomo);
    expect(inviteDetails()).toBeNull();
    expect(within(detailPane()).queryByText('仲間を誘う')).toBeNull();
  });

  it('PG-4: 開くと GET /peers を呼び、誘える人の一覧は全員からメンバー（自分・鈴木 一郎）を除いた人（PG-4-21）', async () => {
    const api = installLoggedInWithGroups();
    await openMain();
    await selectGroupFromList(GROUP_NAME.bousai);
    await findDetailHeading(GROUP_NAME.bousai);
    openInvite();
    await findInviteRow(NAME.sato);
    // Sprint 4 で読み替えた（オーケストレーターの決定。開発の報告 sprint-4-C1-dev-web.md §3.5 の (a)。S2-1-20・search.md §9）:
    // 誘える人の一覧は「相手を探す」のサブネットの選択肢と同じ GET /peers の1回を使い回す（開いた時にまだ読んでいなければ読む）。
    // どちらの順でも、呼ぶのは合わせて1回で重ならない
    expect(api.callsOf(PATH.peers)).toHaveLength(1);
    const rows = [...inviteDetails()!.querySelectorAll('button.peer-option')].map((b) => text(b));
    for (const who of [NAME.tanaka, NAME.sato, NAME.takahashi, NAME.kimura]) {
      expect(
        rows.some((r) => r.startsWith(who)),
        who,
      ).toBe(true);
    }
    for (const member of [NAME.self, NAME.suzuki]) {
      expect(
        rows.some((r) => r.startsWith(member)),
        member,
      ).toBe(false);
    }
  });

  it('PG-4: 人を選ぶ → POST /peer-groups/<id>/invitations がその id で1回呼ばれ、成功が文字で分かる（PG-4-21）', async () => {
    const api = installLoggedInWithGroups();
    const later = deferred();
    api.on(PATH2.invite(GROUP_ID.bousai), () => later.promise);
    await openMain();
    await selectGroupFromList(GROUP_NAME.bousai);
    await findDetailHeading(GROUP_NAME.bousai);
    openInvite();
    const row = await findInviteRow(NAME.sato);
    fireEvent.click(row);
    // 送信中にもう一度押しても1回
    fireEvent.click(await findInviteRow(NAME.sato));
    await settle();
    expect(api.callsOf(PATH2.invite(GROUP_ID.bousai))).toHaveLength(1);
    expect(api.callsOf(PATH2.invite(GROUP_ID.bousai))[0]!.body).toEqual({ peerId: ID.sato });
    await act(async () => {
      later.resolve(
        json(201, invitationBody('eeeeeeee-0000-4000-8000-000000000099', 'bousai', 'self', 'sato', 'pending', 2)),
      );
    });
    await within(inviteDetails()!).findByText(`${NAME.sato}さんを誘いました。返事を待っています。`);
    // Sprint 3 の読み替え（PG-4-21 → FB2-2-20）: 誘った後の行は「返事待ち」
    expect(text(await findInviteRow(NAME.sato))).toContain('返事待ち');
    // 誘っても人数は変わらない（詳細を取り直さない）
    expect(text(detailPane())).toContain('メンバー（2人）');
    expect(api.callsOf(PATH2.group(GROUP_ID.bousai))).toHaveLength(1);
  });

  const refusals: [string, () => Response, string][] = [
    ['409 INVITE_SELF', () => apiError(409, 'INVITE_SELF', '自分を誘うことはできません'), '自分を誘うことはできません'],
    [
      '409 ALREADY_GROUP_MEMBER',
      () => apiError(409, 'ALREADY_GROUP_MEMBER', 'この人はすでにメンバーです'),
      'この人はすでにメンバーです',
    ],
    [
      '409 INVITATION_ALREADY_PENDING',
      () => apiError(409, 'INVITATION_ALREADY_PENDING', 'この人はすでに誘われていて、返事を待っています'),
      'この人はすでに誘われていて、返事を待っています',
    ],
    [
      '403 FORBIDDEN',
      () => apiError(403, 'FORBIDDEN', 'この操作を行う権限がありません'),
      'この操作を行う権限がありません',
    ],
    ['404 PEER_NOT_FOUND', () => ERR.peerNotFound(), '指定された人が見つかりません'],
    [
      '404 PEER_GROUP_NOT_FOUND',
      () => apiError(404, 'PEER_GROUP_NOT_FOUND', '指定されたピアグループが見つかりません'),
      '指定されたピアグループが見つかりません',
    ],
  ];
  for (const [label, reply, message] of refusals) {
    it(`PG-4: ${label} → 応答の message「${message}」を表示し、続けて別の人を誘える（PG-4-21）`, async () => {
      const api = installLoggedInWithGroups();
      api.on(PATH2.invite(GROUP_ID.bousai), (call) =>
        (call.body as { peerId: string }).peerId === ID.sato
          ? reply()
          : json(201, invitationBody('eeeeeeee-0000-4000-8000-000000000098', 'bousai', 'self', 'kimura', 'pending', 2)),
      );
      await openMain();
      await selectGroupFromList(GROUP_NAME.bousai);
      await findDetailHeading(GROUP_NAME.bousai);
      openInvite();
      fireEvent.click(await findInviteRow(NAME.sato));
      await waitFor(() => expect(alertsText()).toContain(message));
      fireEvent.click(await findInviteRow(NAME.kimura));
      await waitFor(() => expect(api.callsOf(PATH2.invite(GROUP_ID.bousai))).toHaveLength(2));
      expect(api.callsOf(PATH2.invite(GROUP_ID.bousai))[1]!.body).toEqual({ peerId: ID.kimura });
      await within(inviteDetails()!).findByText(`${NAME.kimura}さんを誘いました。返事を待っています。`);
    });
  }

  const transient: [string, () => Response | 'unreachable', string][] = [
    ['503', () => ERR.dbUnavailable(), 'データベースに接続できません'],
    ['API_UNREACHABLE', () => 'unreachable', UNREACHABLE_MESSAGE],
  ];
  for (const [label, reply, message] of transient) {
    it(`PG-4: ${label} → 「${message}」を表示し、同じ人をもう一度送れる（PG-4-21）`, async () => {
      const api = installLoggedInWithGroups();
      api.on(PATH2.invite(GROUP_ID.bousai), () => reply());
      await openMain();
      await selectGroupFromList(GROUP_NAME.bousai);
      await findDetailHeading(GROUP_NAME.bousai);
      openInvite();
      fireEvent.click(await findInviteRow(NAME.sato));
      await waitFor(() => expect(alertsText()).toContain(message));
      const row = await findInviteRow(NAME.sato);
      expect(row.getAttribute('aria-disabled')).not.toBe('true');
      api.on(
        PATH2.invite(GROUP_ID.bousai),
        json(201, invitationBody('eeeeeeee-0000-4000-8000-000000000097', 'bousai', 'self', 'sato', 'pending', 2)),
      );
      fireEvent.click(row);
      await waitFor(() => expect(api.callsOf(PATH2.invite(GROUP_ID.bousai))).toHaveLength(2));
      await within(inviteDetails()!).findByText(`${NAME.sato}さんを誘いました。返事を待っています。`);
    });
  }

  it('PG-4: 絞り込みの入力欄の下に例「例: 山田」があり（#invite-filter-example）、入力欄の aria-describedby で結ばれている（peer-group.md §4.2。開発 C1 の決定をサイクル2 で記録）（PG-4-21）', async () => {
    installLoggedInWithGroups();
    await openMain();
    await selectGroupFromList(GROUP_NAME.bousai);
    await findDetailHeading(GROUP_NAME.bousai);
    openInvite();
    await findInviteRow(NAME.sato);
    const filter = within(inviteDetails()!).getByLabelText('名前・所属で絞り込む');
    const example = inviteDetails()!.querySelector('#invite-filter-example');
    expect(text(example)).toBe('例: 山田');
    expect((filter.getAttribute('aria-describedby') ?? '').split(/\s+/)).toContain('invite-filter-example');
  });

  it('PG-4: 誘える人の一覧は名前・所属で絞り込める（ログイン画面と同じ絞り込み）（PG-4-21）', async () => {
    installLoggedInWithGroups();
    await openMain();
    await selectGroupFromList(GROUP_NAME.bousai);
    await findDetailHeading(GROUP_NAME.bousai);
    openInvite();
    await findInviteRow(NAME.sato);
    const filter = within(inviteDetails()!).getByLabelText('名前・所属で絞り込む') as HTMLInputElement;
    fireEvent.change(filter, { target: { value: '市民活動' } });
    await waitFor(() => {
      const rows = [...inviteDetails()!.querySelectorAll('button.peer-option')].map((b) => text(b));
      expect(rows).toHaveLength(1);
      expect(rows[0]).toContain(NAME.sato);
    });
  });
});
