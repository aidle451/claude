// 作るが「APIに接続できません」（API_UNREACHABLE）で終わった時の和らげ方のテスト。受入条件 PG-2-22・PG-2-24 (4)（Sprint 2 サイクル2 で書き直し・追加）
// 画面仕様: docs/design/ui/peer-group.md §2.6（表の API_UNREACHABLE の行）・§2.6.1（離れている間に届いた時）・§2.6.2（「作れたか確かめる」）・§6 のテスト (a)〜(i)、
// graph.md §4.2 の注（「作れたか確かめる」の応答と図）、ADR 0009「サイクル2 追記」
//
// 決まり（§2.6.2）:
// - API_UNREACHABLE の時だけ、補足の文と「作れたか確かめる」のボタンと結果の文（.form-check-result、role="status"）を出す。network は自動では呼ばない
// - 押すと、図の中心によらず GET /peers/<自分の id>/network?depth=3 を1回（確かめている間はボタンが aria-disabled="true"）
// - 判定（findCreatedGroup）: groups に「送った名前（前後の空白を除く）・memberCount 1・memberships に（そのグループ, 自分）」があれば作れていた
// - 図を作り直すのは、成功し・図の中心が自分で・後から始まった図の要求が無い時だけ。失敗の時は図を変えない
// - 押した後もエラー表示・入力・ボタンが残り、フォーカスはボタン。400・503 では出さない。次に「作る」を押すと消える
import { act, cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ERR, UNREACHABLE_MESSAGE, apiError, deferred, json, stubMatchMedia, type FakeApi } from './test/fake-api';
import {
  GROUP_CREATED,
  GROUP_ID,
  ID,
  INTERFACE_CATALOG,
  NETWORK_SATO,
  NETWORK_SELF,
  NETWORK_SELF_WITH_CREATED,
  PATH,
  PATH2,
  installLoggedIn,
  noticeList,
} from './test/fixtures';
import { latestCy, personNodes, resetCreated } from './test/cy-registry';
import {
  alertsText,
  detailTitleText,
  findInterfaceBox,
  nameInput,
  openCreate,
  openNotices,
  purposeInput,
  setValue,
  settle,
  submitButton,
  waitForDetailTitle,
} from './test/groups-screen';
import { centerOn, detailPane, graphStatus, openMain, text, waitForCenter } from './test/screen';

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

const CHECK_LABEL = '作れたか確かめる';
const NOTE =
  '作れたかどうかを確かめられませんでした。作れていることもあるので、すぐには送り直さず、少し時間をおいてから「作れたか確かめる」を押してください。';
const CHECKING = '確かめています…';
const FOUND = '「新しい会」は作れていました。もう一度「作る」を押す必要はありません。入力は「やめる」で閉じられます。';
const NOT_FOUND =
  '「新しい会」は見つかりませんでした。作れていないようです。直前まで接続できなかった時は、少し待ってからもう一度確かめてください。それでも見つからない時は、もう一度「作る」を押してください（入力はそのまま残っています）。';
const FAILED =
  'まだ確かめられません（つながりの図を読み込めませんでした）。作れていることもあるので、「作る」はまだ押さずに、少し時間をおいてから、もう一度「作れたか確かめる」を押してください。';
const AWAY_ANNOUNCE =
  'ピアグループ「新しい会」を作れたかどうかを確かめられませんでした。「ピアグループを作る」を開くと、確かめ方が出ています。';
/** 503 の時の作れなかった読み上げ（§2.6.1。API_UNREACHABLE の時はこの文ではない） */
const FAILED_ANNOUNCE =
  'ピアグループ「新しい会」を作れませんでした。もう一度「ピアグループを作る」を開いて、送り直してください。';

/** POST /peer-groups が API_UNREACHABLE を返す偽の API */
function install(): FakeApi {
  const api = installLoggedIn();
  api.on(PATH2.interfaces, json(200, INTERFACE_CATALOG));
  api.on(PATH2.notifications, json(200, noticeList([])));
  api.on(PATH2.createGroup, () => 'unreachable');
  return api;
}

/** 作るの表示を開き、名前の前後に空白を付けて入力して「作る」を押す（送る名前は「新しい会」） */
async function submit() {
  await openCreate();
  setValue(nameInput(), '  新しい会 ');
  setValue(purposeInput(), '目的');
  fireEvent.click(await findInterfaceBox('地域を元気にしたい'));
  // jsdom の click はフォーカスを移さないので、押す前に「作る」へフォーカスを置く（失敗の後もフォーカスが「作る」に残ることを確かめるため）
  submitButton().focus();
  fireEvent.click(submitButton());
}

async function submitUnreachable() {
  await submit();
  await waitFor(() => expect(alertsText()).toContain(UNREACHABLE_MESSAGE));
}

function checkButton(): HTMLElement {
  return within(detailPane()).getByRole('button', { name: CHECK_LABEL });
}

function queryCheckButton(): HTMLElement | null {
  return within(detailPane()).queryByRole('button', { name: CHECK_LABEL });
}

/** ボタンの下の結果の文（peer-group.md §2.6.2。常に置き、中身だけ入れ替える） */
function checkResult(): HTMLElement {
  const el = detailPane().querySelector<HTMLElement>('.form-check-result');
  if (!el) throw new Error('.form-check-result がありません');
  return el;
}

/** 表示の読み上げ（detail-pane.md §2.1 の visually-hidden の role="status"） */
function announceText(): string {
  const el = detailPane().querySelector('p.visually-hidden[role="status"]');
  if (!el) throw new Error('詳細のペインの表示の読み上げがありません');
  return text(el);
}

const selfNetwork = PATH.network('self');

describe('API_UNREACHABLE の時の表示（PG-2-22。peer-group.md §2.6.2・§6 (a)(g)）', () => {
  it('PG-2: (a) API_UNREACHABLE → 「APIに接続できません」に加えて、補足の文と「作れたか確かめる」のボタンと空の結果の文（role="status"）がエラー表示の中にある。network は自動では呼ばない（PG-2-22）', async () => {
    const api = install();
    await openMain();
    expect(api.callsOf(selfNetwork)).toHaveLength(1);
    await submitUnreachable();
    expect(alertsText()).toContain(NOTE);
    const btn = checkButton();
    expect(btn.closest('[role="alert"]'), 'ボタンが送信のエラー表示の中にない').not.toBeNull();
    expect(btn.getAttribute('type')).toBe('button');
    const result = checkResult();
    expect(result.getAttribute('role')).toBe('status');
    expect(text(result)).toBe('');
    // 結果の文はボタンのすぐ後
    expect(btn.compareDocumentPosition(result) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // 失敗が届いた後に network を呼ばない（自動で確かめない）
    await settle(200);
    expect(api.callsOf(selfNetwork)).toHaveLength(1);
    // フォーカスは「作る」に残る（§2.6 の表）
    expect(document.activeElement).toBe(submitButton());
  });

  const others: [string, () => Response, string][] = [
    ['400', () => apiError(400, 'VALIDATION_ERROR', '入力が正しくありません'), '入力が正しくありません'],
    ['503', () => ERR.dbUnavailable(), 'データベースに接続できません'],
  ];
  for (const [label, reply, message] of others) {
    it(`PG-2: (g) ${label} → 「${message}」だけで、作れたかどうかの補足の文も「作れたか確かめる」のボタンも出さない（PG-2-22）`, async () => {
      const api = install();
      api.on(PATH2.createGroup, () => reply());
      await openMain();
      await submit();
      await waitFor(() => expect(alertsText()).toContain(message));
      expect(alertsText()).not.toContain('作れたかどうか');
      expect(queryCheckButton()).toBeNull();
      await settle(100);
      expect(api.callsOf(selfNetwork)).toHaveLength(1);
    });
  }
});

describe('「作れたか確かめる」を押す（PG-2-22。peer-group.md §2.6.2・§6 (b)〜(f)(i)）', () => {
  it('PG-2: (b) 図の中心が佐藤 花子でも、押すと GET /peers/<自分の id>/network?depth=3 を1回呼ぶ。確かめている間はボタンが aria-disabled="true"（disabled 属性は持たない）で、もう一度押しても要求は増えず、結果の文が「確かめています…」（PG-2-22）', async () => {
    const api = install();
    await openMain();
    await centerOn('sato');
    const selfCallsBefore = api.callsOf(selfNetwork).length;
    const later = deferred();
    api.on(selfNetwork, () => later.promise);
    await submitUnreachable();
    fireEvent.click(checkButton());
    await waitFor(() => expect(api.callsOf(selfNetwork)).toHaveLength(selfCallsBefore + 1));
    await waitFor(() => expect(text(checkResult())).toBe(CHECKING));
    expect(checkButton().getAttribute('aria-disabled')).toBe('true');
    expect(checkButton().hasAttribute('disabled')).toBe(false);
    fireEvent.click(checkButton());
    await settle();
    expect(api.callsOf(selfNetwork)).toHaveLength(selfCallsBefore + 1);
    // 佐藤 花子の図はそのまま要求していない
    expect(api.callsOf(PATH.network('sato'))).toHaveLength(1);
    await act(async () => {
      later.resolve(json(200, NETWORK_SELF_WITH_CREATED));
    });
    await waitFor(() => expect(text(checkResult())).toBe(FOUND));
    expect(checkButton().getAttribute('aria-disabled')).not.toBe('true');
  });

  it('PG-2: (c) 応答に「送った名前（前後の空白を除いた「新しい会」）・memberCount 1・自分との線」のグループがある → 「作れていました」の文（PG-2-22）', async () => {
    const api = install();
    await openMain();
    api.on(selfNetwork, json(200, NETWORK_SELF_WITH_CREATED));
    await submitUnreachable();
    fireEvent.click(checkButton());
    await waitFor(() => expect(text(checkResult())).toBe(FOUND));
  });

  const notFoundCases: [string, unknown][] = [
    ['グループが無い', NETWORK_SELF],
    [
      '同じ名前だが memberCount 2（ほかの人も入っている前からのグループ）',
      {
        ...NETWORK_SELF_WITH_CREATED,
        groups: NETWORK_SELF_WITH_CREATED.groups.map((gr) => ({ ...gr, memberCount: 2 })),
        memberships: [
          ...NETWORK_SELF_WITH_CREATED.memberships,
          { group: GROUP_ID.created, peer: ID.suzuki, strength: 0 },
        ],
      },
    ],
    [
      '同じ名前・memberCount 1 だが、線が自分とではない（ほかの人が同じ名前で作った）',
      {
        ...NETWORK_SELF_WITH_CREATED,
        memberships: [{ group: GROUP_ID.created, peer: ID.suzuki, strength: 0 }],
      },
    ],
    [
      'memberCount 1・自分との線があるが、名前が違う',
      {
        ...NETWORK_SELF_WITH_CREATED,
        groups: NETWORK_SELF_WITH_CREATED.groups.map((gr) => ({ ...gr, name: '新しい会2' })),
      },
    ],
  ];
  for (const [label, body] of notFoundCases) {
    it(`PG-2: (c) 応答が成功し、${label} → 「見つかりませんでした」の文（PG-2-22）`, async () => {
      const api = install();
      await openMain();
      api.on(selfNetwork, json(200, body));
      await submitUnreachable();
      fireEvent.click(checkButton());
      await waitFor(() => expect(text(checkResult())).toBe(NOT_FOUND));
    });
  }

  const failures: [string, () => Response | 'unreachable'][] = [
    ['503', () => ERR.dbUnavailable()],
    ['API_UNREACHABLE', () => 'unreachable'],
    ['500', () => ERR.internal()],
  ];
  for (const [label, reply] of failures) {
    it(`PG-2: (d) 応答が ${label} → 「まだ確かめられません」の文。図はエラーの表示にならず、今の図（人のノード）が残る（PG-2-22・graph.md §4.2 の注）`, async () => {
      const api = install();
      await openMain();
      await waitFor(() => expect(personNodes(latestCy()).length).toBe(NETWORK_SELF.nodes.length));
      const cyBefore = latestCy();
      api.on(selfNetwork, () => reply());
      await submitUnreachable();
      fireEvent.click(checkButton());
      await waitFor(() => expect(text(checkResult())).toBe(FAILED));
      await settle();
      expect(graphStatus().getAttribute('data-state'), `${label} で図がエラーの表示になった`).toBe('idle');
      expect(text(graphStatus())).toBe('');
      expect(personNodes(latestCy()).length).toBe(NETWORK_SELF.nodes.length);
      expect(latestCy()).toBe(cyBefore);
    });
  }

  it('PG-2: (e) 押した後（作れていた・見つからなかった・確かめられない のどれでも）、エラー表示（主文言・補足）・入力した値・ボタンが残り、フォーカスはボタンにある（PG-2-22）', async () => {
    const api = install();
    await openMain();
    const replies: (() => Response | 'unreachable')[] = [
      () => ERR.dbUnavailable(),
      () => json(200, NETWORK_SELF),
      () => json(200, NETWORK_SELF_WITH_CREATED),
    ];
    const expected = [FAILED, NOT_FOUND, FOUND];
    await submitUnreachable();
    for (let n = 0; n < replies.length; n += 1) {
      api.on(selfNetwork, replies[n]!);
      const btn = checkButton();
      btn.focus();
      fireEvent.click(btn);
      await waitFor(() => expect(text(checkResult())).toBe(expected[n]));
      expect(alertsText()).toContain(UNREACHABLE_MESSAGE);
      expect(alertsText()).toContain(NOTE);
      expect(nameInput().value).toBe('  新しい会 ');
      expect(purposeInput().value).toBe('目的');
      expect((await findInterfaceBox('地域を元気にしたい')).checked).toBe(true);
      expect(document.activeElement).toBe(checkButton());
      expect(detailTitleText()).toBe('ピアグループを作る');
    }
  });

  it('PG-2: (f) 図の中心が自分の時は、成功の応答で図を作り直し（作ったグループが図に出る）、読み込み中を出さない（PG-2-22・graph.md §4.2 の注）', async () => {
    const api = install();
    await openMain();
    const later = deferred();
    api.on(selfNetwork, () => later.promise);
    await submitUnreachable();
    fireEvent.click(checkButton());
    await waitFor(() => expect(text(checkResult())).toBe(CHECKING));
    expect(graphStatus().getAttribute('data-state')).toBe('idle');
    expect(text(graphStatus())).toBe('');
    await act(async () => {
      later.resolve(json(200, NETWORK_SELF_WITH_CREATED));
    });
    await waitFor(() => expect(latestCy().getElementById(GROUP_ID.created).length).toBe(1));
    expect(graphStatus().getAttribute('data-state')).toBe('idle');
    expect(text(checkResult())).toBe(FOUND);
  });

  it('PG-2: (f) 図の中心が佐藤 花子の時は、成功の応答でも図を変えない（中心は佐藤 花子のまま・作ったグループは図に入らない）（PG-2-22）', async () => {
    const api = install();
    await openMain();
    await centerOn('sato');
    await waitFor(() => expect(personNodes(latestCy()).length).toBe(NETWORK_SATO.nodes.length));
    api.on(selfNetwork, json(200, NETWORK_SELF_WITH_CREATED));
    await submitUnreachable();
    fireEvent.click(checkButton());
    await waitFor(() => expect(text(checkResult())).toBe(FOUND));
    await settle();
    await waitForCenter('sato');
    expect(latestCy().getElementById(GROUP_ID.created).length).toBe(0);
    expect(personNodes(latestCy()).length).toBe(NETWORK_SATO.nodes.length);
  });

  it('PG-2: (f) 確かめている間に中心を佐藤 花子に変えた（後から図の要求が始まった）→ 確かめの応答が後から届いても図は佐藤 花子のまま（結果の文は出る）（PG-2-22）', async () => {
    const api = install();
    await openMain();
    const later = deferred();
    api.on(selfNetwork, () => later.promise);
    await submitUnreachable();
    fireEvent.click(checkButton());
    await waitFor(() => expect(text(checkResult())).toBe(CHECKING));
    await centerOn('sato');
    await waitFor(() => expect(personNodes(latestCy()).length).toBe(NETWORK_SATO.nodes.length));
    await act(async () => {
      later.resolve(json(200, NETWORK_SELF_WITH_CREATED));
    });
    await settle();
    await waitForCenter('sato');
    expect(latestCy().getElementById(GROUP_ID.created).length).toBe(0);
    expect(personNodes(latestCy()).length).toBe(NETWORK_SATO.nodes.length);
  });

  // テスト設計レビュー C2 要修正2: 判定と結果の文の「◯◯」は「送った名前」（§2.6.2・§6 (c)）。失敗の後に名前の欄を書き換えても、
  // 今の入力ではなく送った名前で確かめる。入力を書き換えた後もボタンと補足は残る前提（§2.6.2 は「次に「作る」を押すと消える」だけ）
  it('PG-2: (c) 「新しい会」で送って API_UNREACHABLE → 名前の欄を「新しい会2」に書き換えてから確かめる → 応答に「新しい会」（memberCount 1・自分との線）がある → 送った名前「新しい会」の「作れていました」の文（今の入力「新しい会2」で判定しない）（PG-2-22）', async () => {
    const api = install();
    await openMain();
    api.on(selfNetwork, json(200, NETWORK_SELF_WITH_CREATED));
    await submitUnreachable();
    setValue(nameInput(), '新しい会2');
    fireEvent.click(checkButton());
    await waitFor(() => expect(text(checkResult())).toBe(FOUND));
    expect(text(checkResult())).not.toContain('新しい会2');
    expect(nameInput().value).toBe('新しい会2');
  });

  it('PG-2: (c) 「別の会」で送って API_UNREACHABLE → 名前の欄を「新しい会」に書き換えてから確かめる → 応答に「新しい会」（memberCount 1・自分との線）しか無い → 送った名前「別の会」の「見つかりませんでした」の文（今の入力「新しい会」で判定しない）（PG-2-22）', async () => {
    const api = install();
    await openMain();
    api.on(selfNetwork, json(200, NETWORK_SELF_WITH_CREATED));
    await openCreate();
    setValue(nameInput(), ' 別の会 ');
    setValue(purposeInput(), '目的');
    fireEvent.click(await findInterfaceBox('地域を元気にしたい'));
    fireEvent.click(submitButton());
    await waitFor(() => expect(alertsText()).toContain(UNREACHABLE_MESSAGE));
    setValue(nameInput(), '新しい会');
    fireEvent.click(checkButton());
    const notFoundOther = NOT_FOUND.replace('「新しい会」', '「別の会」');
    expect(notFoundOther).not.toBe(NOT_FOUND);
    await waitFor(() => expect(text(checkResult())).toBe(notFoundOther));
  });

  it('PG-2: (c) 確かめている間に名前の欄を書き換えても、応答は送った名前で判定する（「新しい会」で送り、確かめの応答を待つ間に「新しい会2」へ → 「新しい会」の「作れていました」の文）（PG-2-22）', async () => {
    const api = install();
    await openMain();
    const later = deferred();
    api.on(selfNetwork, () => later.promise);
    await submitUnreachable();
    fireEvent.click(checkButton());
    await waitFor(() => expect(text(checkResult())).toBe(CHECKING));
    setValue(nameInput(), '新しい会2');
    await act(async () => {
      later.resolve(json(200, NETWORK_SELF_WITH_CREATED));
    });
    await waitFor(() => expect(text(checkResult())).toBe(FOUND));
  });

  it('PG-2: (i) 次に「作る」を押すと、補足の文・ボタン・結果の文が消える（送信中は無い）（PG-2-22）', async () => {
    const api = install();
    await openMain();
    api.on(selfNetwork, json(200, NETWORK_SELF));
    await submitUnreachable();
    fireEvent.click(checkButton());
    await waitFor(() => expect(text(checkResult())).toBe(NOT_FOUND));
    const later = deferred();
    api.on(PATH2.createGroup, () => later.promise);
    fireEvent.click(submitButton());
    await waitFor(() => expect(text(submitButton())).toBe('作っています…'));
    expect(alertsText()).not.toContain(NOTE);
    expect(queryCheckButton()).toBeNull();
    expect(text(detailPane())).not.toContain(NOT_FOUND);
    api.on(selfNetwork, json(200, NETWORK_SELF_WITH_CREATED));
    await act(async () => {
      later.resolve(json(201, GROUP_CREATED));
    });
    await waitForDetailTitle('ピアグループの詳細');
  });
});

describe('作るの表示を離れている間に API_UNREACHABLE が届いた時（PG-2-24 (4)。peer-group.md §2.6.1・§6 (h)）', () => {
  it('PG-2: 応答を待つ間にお知らせを開き「閉じる」にフォーカス → API_UNREACHABLE → お知らせの表示・フォーカスのまま、network は取り直さず、読み上げは「作れたかどうかを確かめられませんでした」の文（503 の「作れませんでした」の文ではない）。開き直すと入力した値と、補足の文と「作れたか確かめる」のボタンが出ている（PG-2-22・PG-2-24）', async () => {
    const api = install();
    await openMain();
    const pending = deferred();
    api.on(PATH2.createGroup, () => pending.promise);
    await submit();
    await waitFor(() => expect(api.callsOf(PATH2.createGroup)).toHaveLength(1));
    await waitFor(() => expect(text(submitButton())).toBe('作っています…'));
    await openNotices();
    const close = within(detailPane()).getByRole('button', { name: '閉じる' });
    close.focus();

    await act(async () => {
      pending.resolve('unreachable');
    });
    await settle();

    expect(detailTitleText()).toBe('お知らせ');
    expect(document.activeElement).toBe(close);
    await waitFor(() => expect(announceText()).toBe(AWAY_ANNOUNCE));
    expect(announceText()).not.toBe(FAILED_ANNOUNCE);
    await settle(100);
    expect(api.callsOf(selfNetwork), '離れている間の API_UNREACHABLE で図を取り直した').toHaveLength(1);

    await openCreate();
    expect(nameInput().value).toBe('  新しい会 ');
    expect(purposeInput().value).toBe('目的');
    expect(alertsText()).toContain(UNREACHABLE_MESSAGE);
    expect(alertsText()).toContain(NOTE);
    expect(checkButton().getAttribute('aria-disabled')).not.toBe('true');
    expect(text(submitButton())).toBe('作る');
  });

  it('PG-2: 確かめている間に作るの表示を離れ、離れている間に結果が届く → 読み上げはしない。開き直すと結果の文が出ている（peer-group.md §2.6.2）（PG-2-22）', async () => {
    const api = install();
    await openMain();
    const later = deferred();
    api.on(selfNetwork, () => later.promise);
    await submitUnreachable();
    fireEvent.click(checkButton());
    await waitFor(() => expect(text(checkResult())).toBe(CHECKING));
    await openNotices();
    const announceBefore = announceText();
    await act(async () => {
      later.resolve(json(200, NETWORK_SELF_WITH_CREATED));
    });
    await settle();
    expect(detailTitleText()).toBe('お知らせ');
    expect(announceText()).toBe(announceBefore);
    expect(announceText()).not.toContain('作れていました');
    await openCreate();
    expect(text(checkResult())).toBe(FOUND);
  });
});

// 開発 C2 の申し送り §5-2: 「やめる」は下書きを捨てるので、その下書きの送信のエラー表示（と「作れたか確かめる」・結果の文）も捨てる。
// 仕様: peer-group.md §2.6.1 (1)「失敗の時は、入力を残したまま「やめる」で捨てられる」・§2.9「下書きを捨てるのは「やめる」…」。
// 開き直した時は「作るを開いた直後」と同じ（入力が空・エラー表示なし）
describe('失敗の後に「やめる」で捨てて開き直す（peer-group.md §2.6.1 (1)・§2.9。開発 C2 の申し送り）', () => {
  function cancelButton(): HTMLElement {
    return within(detailPane()).getByRole('button', { name: 'やめる' });
  }

  /** エラー表示・補足・ボタン・結果の文が1つも無い（開いた直後と同じ） */
  function expectNoSubmitError() {
    expect(alertsText()).not.toContain(UNREACHABLE_MESSAGE);
    expect(alertsText()).not.toContain('データベースに接続できません');
    expect(alertsText()).not.toContain(NOTE);
    expect(queryCheckButton()).toBeNull();
    for (const t of [CHECKING, FOUND, NOT_FOUND, FAILED]) expect(text(detailPane())).not.toContain(t);
  }

  it('PG-2: 503 で失敗 → 「やめる」→ もう一度「ピアグループを作る」を開くと、入力は空で、送信のエラー表示（「データベースに接続できません」）が出ていない（PG-2-22）', async () => {
    const api = install();
    api.on(PATH2.createGroup, () => ERR.dbUnavailable());
    await openMain();
    await submit();
    await waitFor(() => expect(alertsText()).toContain('データベースに接続できません'));
    fireEvent.click(cancelButton());
    await waitFor(() => expect(detailTitleText()).not.toBe('ピアグループを作る'));
    await openCreate();
    expect(nameInput().value).toBe('');
    expect(purposeInput().value).toBe('');
    expectNoSubmitError();
  });

  const results: [string, () => Response | 'unreachable', string][] = [
    ['結果の文なし（押す前）', () => json(200, NETWORK_SELF), ''],
    ['作れていました', () => json(200, NETWORK_SELF_WITH_CREATED), FOUND],
    ['見つかりませんでした', () => json(200, NETWORK_SELF), NOT_FOUND],
    ['まだ確かめられません', () => ERR.dbUnavailable(), FAILED],
  ];
  for (const [label, reply, expected] of results) {
    it(`PG-2: API_UNREACHABLE（${label}）→ 「やめる」→ もう一度開くと、入力は空で、「APIに接続できません」・補足の文・「作れたか確かめる」のボタン・結果の文が出ていない（PG-2-22）`, async () => {
      const api = install();
      await openMain();
      api.on(selfNetwork, () => reply());
      await submitUnreachable();
      if (expected !== '') {
        fireEvent.click(checkButton());
        await waitFor(() => expect(text(checkResult())).toBe(expected));
      }
      fireEvent.click(cancelButton());
      await waitFor(() => expect(detailTitleText()).not.toBe('ピアグループを作る'));
      await openCreate();
      expect(nameInput().value).toBe('');
      expectNoSubmitError();
      // 開き直した後に入れ直して送ると、ふつうに送れる（前の失敗の内容に引きずられない）
      api.on(PATH2.createGroup, json(201, GROUP_CREATED));
      api.on(selfNetwork, json(200, NETWORK_SELF_WITH_CREATED));
      setValue(nameInput(), '新しい会');
      setValue(purposeInput(), '目的');
      fireEvent.click(await findInterfaceBox('地域を元気にしたい'));
      fireEvent.click(submitButton());
      await waitForDetailTitle('ピアグループの詳細');
    });
  }

  it('PG-2: 確かめている間に「やめる」→ 確かめの応答が後から届く → もう一度開いても結果の文・ボタンは出ておらず、図も作り直さない（PG-2-22・graph.md §4.2 の注）', async () => {
    const api = install();
    await openMain();
    await waitFor(() => expect(personNodes(latestCy()).length).toBe(NETWORK_SELF.nodes.length));
    const later = deferred();
    api.on(selfNetwork, () => later.promise);
    await submitUnreachable();
    fireEvent.click(checkButton());
    await waitFor(() => expect(text(checkResult())).toBe(CHECKING));
    fireEvent.click(cancelButton());
    await waitFor(() => expect(detailTitleText()).not.toBe('ピアグループを作る'));
    await act(async () => {
      later.resolve(json(200, NETWORK_SELF_WITH_CREATED));
    });
    await settle(100);
    expect(latestCy().getElementById(GROUP_ID.created).length, '捨てた確かめの応答で図を作り直した').toBe(0);
    await openCreate();
    expectNoSubmitError();
  });
});

// 開発 C2 の申し送り §5-3: 確かめている間に「作る」を押し直すと、送信のエラー表示（補足・ボタン・結果の文）は消える（§2.6.2「次に「作る」を押すと消す」）。
// その時に応答待ちだった確かめは古い送信についてのものなので、後から届いても結果の文・図を書き換えない（実装は確かめの要求を捨てる）。
// 仕様に明記は無い（報告に記載）。期待は §2.6.2 の「次に「作る」を押すと消す」と graph.md §4.2 の注から決めた
describe('確かめている間に「作る」を押し直す（peer-group.md §2.6.2・graph.md §4.2 の注。開発 C2 の申し送り）', () => {
  /** API_UNREACHABLE → 「作れたか確かめる」を押し、確かめの応答を止めておく */
  async function checkPending() {
    const api = install();
    await openMain();
    await waitFor(() => expect(personNodes(latestCy()).length).toBe(NETWORK_SELF.nodes.length));
    const stale = deferred();
    api.on(selfNetwork, () => stale.promise);
    await submitUnreachable();
    fireEvent.click(checkButton());
    await waitFor(() => expect(text(checkResult())).toBe(CHECKING));
    return { api, stale };
  }

  it('PG-2: 押し直した「作る」も API_UNREACHABLE → 古い確かめの応答（作れていた）が後から届いても、結果の文は空のまま・図は作り直さない。ボタンは押せ、押すと確かめの要求が新しく1回出る（PG-2-22）', async () => {
    const { api, stale } = await checkPending();
    const cyBefore = latestCy();
    const checksBefore = api.callsOf(selfNetwork).length;
    fireEvent.click(submitButton());
    await waitFor(() => expect(api.callsOf(PATH2.createGroup)).toHaveLength(2));
    await waitFor(() => expect(alertsText()).toContain(NOTE));
    expect(text(checkResult())).toBe('');
    await act(async () => {
      stale.resolve(json(200, NETWORK_SELF_WITH_CREATED));
    });
    await settle(100);
    expect(text(checkResult()), '古い確かめの応答で結果の文を書き換えた').toBe('');
    expect(latestCy().getElementById(GROUP_ID.created).length, '古い確かめの応答で図を作り直した').toBe(0);
    expect(latestCy()).toBe(cyBefore);
    expect(personNodes(latestCy()).length).toBe(NETWORK_SELF.nodes.length);
    // 新しい失敗についての確かめはふつうにできる（古い確かめの「確かめている間」の印が残っていない）
    expect(checkButton().getAttribute('aria-disabled')).not.toBe('true');
    api.on(selfNetwork, json(200, NETWORK_SELF));
    fireEvent.click(checkButton());
    await waitFor(() => expect(text(checkResult())).toBe(NOT_FOUND));
    expect(api.callsOf(selfNetwork)).toHaveLength(checksBefore + 1);
  });

  it('PG-2: 押し直した「作る」の応答を待つ間に古い確かめの応答（作れていた）が届いても、「作っています…」のまま結果の文・補足・ボタンは出ず、図も変えない。続く 503 では 503 の表示だけ（PG-2-22）', async () => {
    const { api, stale } = await checkPending();
    const cyBefore = latestCy();
    const sending = deferred();
    api.on(PATH2.createGroup, () => sending.promise);
    fireEvent.click(submitButton());
    await waitFor(() => expect(text(submitButton())).toBe('作っています…'));
    await act(async () => {
      stale.resolve(json(200, NETWORK_SELF_WITH_CREATED));
    });
    await settle(100);
    expect(text(submitButton())).toBe('作っています…');
    expect(queryCheckButton()).toBeNull();
    expect(text(detailPane())).not.toContain(FOUND);
    expect(latestCy().getElementById(GROUP_ID.created).length, '古い確かめの応答で図を作り直した').toBe(0);
    expect(latestCy()).toBe(cyBefore);
    await act(async () => {
      sending.resolve(ERR.dbUnavailable());
    });
    await waitFor(() => expect(alertsText()).toContain('データベースに接続できません'));
    expect(alertsText()).not.toContain(NOTE);
    expect(queryCheckButton()).toBeNull();
    expect(text(detailPane())).not.toContain(FOUND);
  });
});

// デザインレビュー C3 要修正3（受入条件 PG-2-22 に追記。テストは必須）: 「作る」を押した時に送る前の確かめ（§2.5）で止まり POST を呼ばない時も、
// 送信のエラー表示（主文言・補足・ボタン・結果の文）を消し、応答待ちの確かめを捨てる（peer-group.md §2.6 の末尾・§2.6.2「消す・捨てる時のまとめ」）。
// サイクル2 の実装済みの振る舞い。MainScreen の分割（C3 開発）で壊れやすいので守る
describe('送る前の確かめで止まった「作る」でも消す（PG-2-22。peer-group.md §2.6・§2.6.2）', () => {
  it('PG-2: API_UNREACHABLE →「作れたか確かめる」で「見つかりませんでした」→ 名前を空にして「作る」→ POST は呼ばれず（1回のまま）名前のエラーが出て、「APIに接続できません」・補足・ボタン・結果の文が消える（PG-2-22）', async () => {
    const api = install();
    await openMain();
    api.on(selfNetwork, json(200, NETWORK_SELF));
    await submitUnreachable();
    fireEvent.click(checkButton());
    await waitFor(() => expect(text(checkResult())).toBe(NOT_FOUND));

    setValue(nameInput(), '');
    fireEvent.click(submitButton());
    await waitFor(() => expect(text(detailPane())).toContain('名前を入れてください'));
    await settle();

    expect(api.callsOf(PATH2.createGroup)).toHaveLength(1);
    expect(nameInput().getAttribute('aria-invalid')).toBe('true');
    expect(alertsText()).not.toContain(UNREACHABLE_MESSAGE);
    expect(alertsText()).not.toContain(NOTE);
    expect(queryCheckButton()).toBeNull();
    expect(text(detailPane())).not.toContain(NOT_FOUND);
    // 入力の残り（目的）はそのまま
    expect(purposeInput().value).toBe('目的');
  });

  it('PG-2: 確かめている間に名前を空にして「作る」（送る前の確かめで止まる）→ 古い確かめの応答（作れていた）が後から届いても、結果の文は出ず・ボタンも出ず、図も作り直さない（PG-2-22・graph.md §4.2 の注）', async () => {
    const api = install();
    await openMain();
    await waitFor(() => expect(personNodes(latestCy()).length).toBe(NETWORK_SELF.nodes.length));
    const stale = deferred();
    api.on(selfNetwork, () => stale.promise);
    await submitUnreachable();
    fireEvent.click(checkButton());
    await waitFor(() => expect(text(checkResult())).toBe(CHECKING));
    const cyBefore = latestCy();

    setValue(nameInput(), '   ');
    fireEvent.click(submitButton());
    await waitFor(() => expect(text(detailPane())).toContain('名前を入れてください'));
    expect(queryCheckButton()).toBeNull();
    expect(text(detailPane())).not.toContain(CHECKING);

    await act(async () => {
      stale.resolve(json(200, NETWORK_SELF_WITH_CREATED));
    });
    await settle(100);

    expect(api.callsOf(PATH2.createGroup)).toHaveLength(1);
    expect(text(detailPane())).not.toContain(FOUND);
    expect(queryCheckButton()).toBeNull();
    expect(alertsText()).not.toContain(NOTE);
    expect(latestCy().getElementById(GROUP_ID.created).length, '捨てた確かめの応答で図を作り直した').toBe(0);
    expect(latestCy()).toBe(cyBefore);
  });

  // テスト設計レビュー C3 要修正2: §2.6.2「消す・捨てる時のまとめ」の「作る」の行（送る前の確かめで止まった時も）の
  // 「ボタンの『確かめている間』も解く（押し直した送信がまた API_UNREACHABLE になれば、新しい確かめを1回送れる）」。
  // 送る前の確かめで止まった時の消し方を「エラー表示を消すだけ」にし、続く送信では「エラー表示が残っている時だけ」消す分け方だと、
  // 確かめている間の印が残り、押し直した送信の後の「作れたか確かめる」が何もしなくなる
  it('PG-2: 確かめている間に名前を空にして「作る」（送る前の確かめで止まる）→ 名前を「新しい会」に戻して「作る」→ また API_UNREACHABLE →「作れたか確かめる」は押せ、押すと自分を中心にした network が新しく1回出て「確かめています…」→ 応答で結果の文が出る（PG-2-22）', async () => {
    const api = install();
    await openMain();
    await waitFor(() => expect(personNodes(latestCy()).length).toBe(NETWORK_SELF.nodes.length));
    const stale = deferred();
    api.on(selfNetwork, () => stale.promise);
    await submitUnreachable();
    fireEvent.click(checkButton());
    await waitFor(() => expect(text(checkResult())).toBe(CHECKING));

    // 送る前の確かめで止まる（POST は呼ばない）
    setValue(nameInput(), '');
    fireEvent.click(submitButton());
    await waitFor(() => expect(text(detailPane())).toContain('名前を入れてください'));
    expect(queryCheckButton()).toBeNull();
    // 古い確かめの応答は、押し直す前に届けておく（捨てられる）
    await act(async () => {
      stale.resolve(json(200, NETWORK_SELF));
    });
    await settle(100);

    // 名前を戻して押し直す → また API_UNREACHABLE
    setValue(nameInput(), '新しい会');
    fireEvent.click(submitButton());
    await waitFor(() => expect(api.callsOf(PATH2.createGroup)).toHaveLength(2));
    await waitFor(() => expect(alertsText()).toContain(NOTE));
    expect(text(checkResult())).toBe('');
    expect(checkButton().getAttribute('aria-disabled'), '確かめている間の印が残っている').not.toBe('true');

    // 新しい確かめを1回送れる
    const fresh = deferred();
    api.on(selfNetwork, () => fresh.promise);
    const checksBefore = api.callsOf(selfNetwork).length;
    fireEvent.click(checkButton());
    await waitFor(() => expect(text(checkResult()), '押しても確かめが始まらない').toBe(CHECKING));
    expect(api.callsOf(selfNetwork), '押し直した送信の後の確かめの要求の回数').toHaveLength(checksBefore + 1);
    await act(async () => {
      fresh.resolve(json(200, NETWORK_SELF));
    });
    await waitFor(() => expect(text(checkResult())).toBe(NOT_FOUND));
    expect(api.callsOf(selfNetwork)).toHaveLength(checksBefore + 1);
  });
});

// PG-2-22「名前などの欄を書き換えても文とボタンは残り」の、名前以外の欄（目的・インターフェース）の分（サイクル3 で追加）。
// 名前の書き換えは上の (c) の3件で確かめている
describe('目的・インターフェースを書き換えても残す（PG-2-22。peer-group.md §2.6・§2.6.2 の「消す・捨てる時のまとめ」）', () => {
  it('PG-2: API_UNREACHABLE →「作れたか確かめる」で「見つかりませんでした」→ 目的を書き換え、インターフェースを1つ足し、元のものを外す → 「APIに接続できません」・補足・ボタン・結果の文が残り、POST は1回のまま（PG-2-22）', async () => {
    const api = install();
    await openMain();
    api.on(selfNetwork, json(200, NETWORK_SELF));
    await submitUnreachable();
    fireEvent.click(checkButton());
    await waitFor(() => expect(text(checkResult())).toBe(NOT_FOUND));

    setValue(purposeInput(), '書き換えた目的');
    fireEvent.click(await findInterfaceBox('データ分析'));
    fireEvent.click(await findInterfaceBox('地域を元気にしたい'));
    await settle();

    expect(alertsText()).toContain(UNREACHABLE_MESSAGE);
    expect(alertsText()).toContain(NOTE);
    expect(checkButton().getAttribute('aria-disabled')).not.toBe('true');
    expect(text(checkResult())).toBe(NOT_FOUND);
    expect(api.callsOf(PATH2.createGroup)).toHaveLength(1);
  });
});
