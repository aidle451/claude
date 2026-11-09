// ピアグループを作る画面のテスト。受入条件 PG-2-20〜PG-2-23・PG-4-25
// 画面仕様: docs/design/ui/peer-group.md §2（作る）・§3.6（作ったところの案内）・§4.5（作った直後は「仲間を誘う」を開く）、
// graph.md §2.4・§4.2（図の静かな取り直しの間は「今の図には入っていません」を出さない）、app-shell.md §5.1
import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react';
import { StrictMode, createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { ERR, UNREACHABLE_MESSAGE, apiError, deferred, json, stubMatchMedia } from './test/fake-api';
import {
  GROUP_CREATED,
  GROUP_ID,
  ID,
  INTERFACE_CATALOG,
  NAME,
  NETWORK_SELF,
  NETWORK_SELF_WITH_CREATED,
  PATH,
  PATH2,
  PEERS,
  groupDetail,
  interfaceId,
  installLoggedIn,
} from './test/fixtures';
import { latestCy, resetCreated, selectedIds } from './test/cy-registry';
import {
  alertsText,
  findDetailHeading,
  findInterfaceBox,
  findInviteRow,
  inviteDetails,
  nameInput,
  openCreate,
  purposeInput,
  selectGroupFromList,
  selectionLineText,
  setValue,
  settle,
  submitButton,
  waitForDetailTitle,
} from './test/groups-screen';
import { detailPane, graphStatus, openMain, text, waitForCenter, waitForScreen } from './test/screen';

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

const NOT_IN_GRAPH = '今の図には入っていません';
/** 2つ目に作るグループの 201 の本文（作った人は自分・メンバー1人） */
const SECOND_CREATED = groupDetail('lab', ['self'], { isMember: true, similarity: 0.2 });

function install() {
  const api = installLoggedIn();
  api.on(PATH2.interfaces, json(200, INTERFACE_CATALOG));
  api.on(PATH2.createGroup, json(201, GROUP_CREATED));
  return api;
}

/** 名前・目的を入れ、指定のインターフェースを選ぶ */
async function fill(name: string, purpose: string, interfaces: string[]) {
  setValue(nameInput(), name);
  setValue(purposeInput(), purpose);
  for (const i of interfaces) fireEvent.click(await findInterfaceBox(i));
}

describe('作成の画面の構成と送信（PG-2-20）', () => {
  it('PG-2: ヘッダーの「ピアグループを作る」→ 詳細のペインが作るの表示になり、フォーカスが見出しへ。GET /interfaces を呼ぶ（PG-2-20）', async () => {
    const api = install();
    await openMain();
    await openCreate();
    expect(document.activeElement?.id).toBe('detail-title');
    await waitFor(() => expect(api.callsOf(PATH2.interfaces)).toHaveLength(1));
  });

  it('PG-2: 名前・目的の入力欄と、インターフェースを思い・技術・活動の別が文字で分かる形で選ぶ欄がある（入れ子の fieldset の legend に種別の文字）（PG-2-20）', async () => {
    install();
    await openMain();
    await openCreate();
    expect(nameInput().tagName).toBe('INPUT');
    expect(purposeInput().tagName).toBe('TEXTAREA');
    await findInterfaceBox('データ分析');
    const picker = within(detailPane()).getByRole('group', { name: /^インターフェース/ });
    for (const [label, names] of [
      ['思い', ['技術で社会課題を解きたい', '地域を元気にしたい']],
      ['技術', ['データ分析', 'Web制作']],
      ['活動', ['防災訓練', '子ども食堂']],
    ] as const) {
      const sub = within(picker).getByRole('group', { name: label });
      for (const n of names) expect(within(sub).getByRole('checkbox', { name: n })).toBeTruthy();
    }
    // 一覧の全件がチェックボックスになっている
    expect(within(picker).getAllByRole('checkbox')).toHaveLength(INTERFACE_CATALOG.interfaces.length);
  });

  it('PG-2: 入力して送ると POST /peer-groups が1回、入力の値（名前は前後の空白を除く・目的は改行を \\n にそろえる・選んだ id は一覧の順）で呼ばれる（PG-2-20）', async () => {
    const api = install();
    await openMain();
    await openCreate();
    // 一覧の順は 地域を元気にしたい（思い）→ データ分析（技術）。選ぶ順を逆にしても一覧の順で送る
    await fill('  新しい会 ', '一行目\r\n二行目', ['データ分析', '地域を元気にしたい']);
    fireEvent.click(submitButton());
    await waitFor(() => expect(api.callsOf(PATH2.createGroup)).toHaveLength(1));
    expect(api.callsOf(PATH2.createGroup)[0]!.body).toEqual({
      name: '新しい会',
      purpose: '一行目\n二行目',
      interfaceIds: [interfaceId('地域を元気にしたい'), interfaceId('データ分析')],
    });
  });

  it('PG-2: 成功後は 201 の本文でグループの詳細を出し（見出し「ピアグループの詳細」・名前・作ったところの案内）、GET /peer-groups/<id> は呼ばない。図（network）を取り直す（PG-2-20）', async () => {
    const api = install();
    await openMain();
    expect(api.callsOf(PATH.network('self'))).toHaveLength(1);
    api.on(PATH.network('self'), json(200, NETWORK_SELF_WITH_CREATED));
    await openCreate();
    await fill('新しい会', '一行目\n二行目', ['地域を元気にしたい']);
    fireEvent.click(submitButton());
    await waitForDetailTitle('ピアグループの詳細');
    expect(text(await within(detailPane()).findByRole('heading', { level: 3, name: /新しい会/ }))).toContain(
      '新しい会',
    );
    expect(text(detailPane())).toContain('ピアグループを作りました');
    await waitFor(() => expect(api.callsOf(PATH.network('self'))).toHaveLength(2));
    await settle();
    expect(api.callsOf(PATH2.group(GROUP_ID.created))).toHaveLength(0);
    // 取り直した図に作ったグループが入り、選択中になる
    await waitFor(() => expect(selectedIds(latestCy())).toEqual([GROUP_ID.created]));
  });

  it('PG-2: 図の取り直しの応答を待つ間も、選択中の行・詳細に「今の図には入っていません」が出ず、選択中の行は「ピアグループ「新しい会」を選んでいます」。読み込み中の表示も出さない（PG-2-20・graph.md §4.2）', async () => {
    const api = install();
    await openMain();
    const later = deferred();
    api.on(PATH.network('self'), () => later.promise);
    await openCreate();
    await fill('新しい会', '目的', ['地域を元気にしたい']);
    fireEvent.click(submitButton());
    await waitForDetailTitle('ピアグループの詳細');
    await waitFor(() => expect(api.callsOf(PATH.network('self'))).toHaveLength(2));
    await settle();
    expect(selectionLineText()).toBe('ピアグループ「新しい会」を選んでいます');
    expect(text(detailPane())).not.toContain(NOT_IN_GRAPH);
    expect(selectionLineText()).not.toContain(NOT_IN_GRAPH);
    expect(graphStatus().getAttribute('data-state')).toBe('idle');
    await act(async () => {
      later.resolve(json(200, NETWORK_SELF_WITH_CREATED));
    });
    await waitFor(() => expect(selectedIds(latestCy())).toEqual([GROUP_ID.created]));
    expect(text(detailPane())).not.toContain(NOT_IN_GRAPH);
  });

  it('PG-2: 作った直後に、図の一覧で同じグループを選び直しても GET /peer-groups/<id> を呼ばず、案内も残る（peer-group.md §3.1・§6）（PG-2-20）', async () => {
    const api = install();
    await openMain();
    api.on(PATH.network('self'), json(200, NETWORK_SELF_WITH_CREATED));
    await openCreate();
    await fill('新しい会', '目的', ['地域を元気にしたい']);
    fireEvent.click(submitButton());
    await waitForDetailTitle('ピアグループの詳細');
    await waitFor(() => expect(api.callsOf(PATH.network('self'))).toHaveLength(2));
    await selectGroupFromList('新しい会');
    await settle();
    expect(api.callsOf(PATH2.group(GROUP_ID.created))).toHaveLength(0);
    expect(text(detailPane())).toContain('ピアグループを作りました');
  });
});

describe('作った直後に誘う（PG-4-25）', () => {
  it('PG-4: 201 の後、「仲間を誘う」の <details> が open で、フォーカスがその <summary> にある。GET /peers の応答の後、誘える人の一覧に自分がいない（PG-4-25）', async () => {
    const api = install();
    await openMain();
    api.on(PATH.network('self'), json(200, NETWORK_SELF_WITH_CREATED));
    await openCreate();
    await fill('新しい会', '目的', ['地域を元気にしたい']);
    fireEvent.click(submitButton());
    await waitForDetailTitle('ピアグループの詳細');
    await waitFor(() => expect(inviteDetails()?.open).toBe(true));
    const summary = inviteDetails()!.querySelector('summary');
    expect(summary).not.toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(summary));
    await waitFor(() => expect(api.callsOf(PATH.peers).length).toBeGreaterThanOrEqual(1));
    await findInviteRow(NAME.sato);
    const rows = [...inviteDetails()!.querySelectorAll('button.peer-option')].map((b) => text(b));
    expect(rows.some((r) => r.startsWith(NAME.self))).toBe(false);
    expect(rows.some((r) => r.startsWith(NAME.suzuki))).toBe(true);
  });
});

// 開発 C2 の申し送り §5-1（動作確認 C1 参考4）: 作った直後は、同じ描画の中で「開いた時の effect」（StrictMode では2回）と
// <details> の開閉の知らせから続けて一覧の読み込みが呼ばれる。peer-group.md §4.2「一覧がまだ無ければ GET /peers を呼ぶ
// （ログインの間は一度読めたら持ち続ける）」により、要求は1回
describe('作った直後の誘える人の一覧の要求は1回（PG-4-25・peer-group.md §4.2。開発 C2 の申し送り）', () => {
  /** 本番（main.tsx）と同じく StrictMode で描き、自分が中心の図になるまで待つ */
  async function openMainStrict() {
    render(createElement(StrictMode, null, createElement(App)));
    await waitForScreen('main');
    await waitForCenter('self');
  }

  async function createNow() {
    await openCreate();
    await fill('新しい会', '目的', ['地域を元気にしたい']);
    fireEvent.click(submitButton());
    await waitForDetailTitle('ピアグループの詳細');
    await waitFor(() => expect(inviteDetails()?.open).toBe(true));
  }

  for (const strict of [true, false]) {
    const label = strict ? 'StrictMode（本番と同じ）' : 'StrictMode なし';
    it(`PG-4: ${label}で作った直後、GET /peers の応答を待つ間も届いた後も、GET /peers は1回だけ（開いた時の effect と <details> の開閉の知らせが重なっても1回）（PG-4-25）`, async () => {
      const api = install();
      const later = deferred();
      api.on(PATH.peers, () => later.promise);
      if (strict) await openMainStrict();
      else await openMain();
      api.on(PATH.network('self'), json(200, NETWORK_SELF_WITH_CREATED));
      // Sprint 4 で読み替えた（オーケストレーターの決定。開発の報告 sprint-4-C1-dev-web.md §3.5 の (a)。S2-1-20・search.md §9）:
      // 画面を出すと「相手を探す」のサブネットの選択肢のために GET /peers を1回読む（応答は待たせたまま）。
      // 作った直後の「仲間を誘う」はその同じ1回を使い回し、重ねて呼ばない
      await waitFor(() => expect(api.callsOf(PATH.peers)).toHaveLength(1));
      await createNow();
      await waitFor(() => expect(api.callsOf(PATH.peers).length).toBeGreaterThanOrEqual(1));
      // <details> の toggle の知らせ（非同期に届く）と effect の2回目を待つ
      await settle(100);
      expect(api.callsOf(PATH.peers), '応答を待つ間に GET /peers が重なった').toHaveLength(1);
      expect(text(inviteDetails())).toContain('誘える人を読み込み中…');
      await act(async () => {
        later.resolve(json(200, PEERS));
      });
      await findInviteRow(NAME.sato);
      await settle(100);
      expect(api.callsOf(PATH.peers), '一覧が届いた後に GET /peers をもう一度呼んだ').toHaveLength(1);
    });
  }

  // 総合レビュー C2 要修正1 (c): 2つ目のグループを作ると、その詳細の「仲間を誘う」は新しく作られ、開いた時の effect が
  // 一覧の状態によらず読み込みを呼ぶ。そこで止めるのは MainScreen.loadPeers 側の守り（一度読めたら読まない）だけなので、
  // MainScreen を分ける時にその守りを落とすと、このテストが落ちる（InvitePanel 側の守りは InvitePanel.test.tsx）
  for (const strict of [true, false]) {
    const label = strict ? 'StrictMode（本番と同じ）' : 'StrictMode なし';
    it(`PG-4: ${label}で、1つ目を作って誘える人の一覧が届いた後に2つ目を作る → 2つ目の「仲間を誘う」はすぐ一覧を出し、GET /peers は1回のまま（ログインの間は一度読めたら持ち続ける）（PG-4-25・peer-group.md §4.2）`, async () => {
      const api = install();
      if (strict) await openMainStrict();
      else await openMain();
      api.on(PATH.network('self'), json(200, NETWORK_SELF_WITH_CREATED));
      await createNow();
      await findInviteRow(NAME.sato);
      await settle(100);
      expect(api.callsOf(PATH.peers)).toHaveLength(1);

      api.on(PATH2.createGroup, json(201, SECOND_CREATED));
      await openCreate();
      await fill(SECOND_CREATED.name, '目的', ['地域を元気にしたい']);
      fireEvent.click(submitButton());
      await findDetailHeading(SECOND_CREATED.name);
      await waitFor(() => expect(inviteDetails()?.open).toBe(true));
      expect(text(inviteDetails())).not.toContain('誘える人を読み込み中…');
      await findInviteRow(NAME.sato);
      await settle(100);
      expect(api.callsOf(PATH2.createGroup)).toHaveLength(2);
      expect(api.callsOf(PATH.peers), '2つ目を作った直後に GET /peers を読み直した').toHaveLength(1);
    });
  }

  it('PG-4: 作った直後に一覧が届いた後、「仲間を誘う」を閉じて開き直しても GET /peers は増えない（一度読めたら持ち続ける）（PG-4-25・peer-group.md §4.2）', async () => {
    const api = install();
    await openMainStrict();
    api.on(PATH.network('self'), json(200, NETWORK_SELF_WITH_CREATED));
    await createNow();
    await findInviteRow(NAME.sato);
    await settle(100);
    expect(api.callsOf(PATH.peers)).toHaveLength(1);
    const details = inviteDetails()!;
    await act(async () => {
      details.open = false;
    });
    await settle(50);
    await act(async () => {
      details.open = true;
    });
    await settle(100);
    expect(api.callsOf(PATH.peers)).toHaveLength(1);
    await findInviteRow(NAME.sato);
  });
});

describe('作った直後の詳細の並び（peer-group.md §3.2・§3.6。サイクル2）', () => {
  it('PG-4: 作ったところの案内は「ピアグループを作りました。作った内容は上に出ています。続けて、下の「仲間を誘う」から、ほかのピアを誘えます。」で、メンバーの後・「仲間を誘う」の直前にあり、「仲間を誘う」は詳細の最後（PG-4-25）', async () => {
    const api = install();
    await openMain();
    api.on(PATH.network('self'), json(200, NETWORK_SELF_WITH_CREATED));
    await openCreate();
    await fill('新しい会', '目的', ['地域を元気にしたい']);
    fireEvent.click(submitButton());
    await waitForDetailTitle('ピアグループの詳細');
    await waitFor(() => expect(inviteDetails()?.open).toBe(true));
    const invite = inviteDetails()!;
    const note = detailPane().querySelector('p.form-success');
    // 先頭のチェックの印（aria-hidden）を除いた、読み上げられる文で比べる
    const spoken = note!.cloneNode(true) as Element;
    spoken.querySelectorAll('[aria-hidden="true"]').forEach((el) => el.remove());
    expect(text(spoken)).toBe(
      'ピアグループを作りました。作った内容は上に出ています。続けて、下の「仲間を誘う」から、ほかのピアを誘えます。',
    );
    const members = detailPane().querySelector('ul.member-list');
    expect(members!.compareDocumentPosition(note!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(note!.compareDocumentPosition(invite) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // 案内と「仲間を誘う」の間に、見出し・ボタン・一覧が無い（直前）
    const between = [...detailPane().querySelectorAll('h3, h4, button, ul, dl, p.form-success')].filter(
      (el) =>
        el !== note &&
        (note!.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0 &&
        (el.compareDocumentPosition(invite) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
    );
    expect(between.map((el) => `${el.tagName} ${text(el)}`)).toEqual([]);
  });
});

describe('送る前の確かめ（PG-2-21）', () => {
  const cases: [string, string, string, string[], string][] = [
    ['名前が空', '', '目的', ['データ分析'], '名前を入れてください'],
    ['名前が空白だけ', ' \u3000 ', '目的', ['データ分析'], '名前を入れてください'],
    ['名前が41文字', 'あ'.repeat(41), '目的', ['データ分析'], '名前は40文字までです（今 41文字）'],
    ['目的が空', '新しい会', '', ['データ分析'], '目的・志を入れてください'],
    ['目的が201文字', '新しい会', 'あ'.repeat(201), ['データ分析'], '目的・志は200文字までです（今 201文字）'],
    ['インターフェース0件', '新しい会', '目的', [], 'インターフェースを1つ以上選んでください'],
  ];
  for (const [label, name, purpose, picks, message] of cases) {
    it(`PG-2: ${label} → POST を呼ばず、理由「${message}」が文字で出る（PG-2-21）`, async () => {
      const api = install();
      await openMain();
      await openCreate();
      await findInterfaceBox('データ分析');
      await fill(name, purpose, picks);
      fireEvent.click(submitButton());
      await within(detailPane()).findByText(message, { exact: false });
      await settle();
      expect(api.callsOf(PATH2.createGroup)).toHaveLength(0);
    });
  }

  it('PG-2: 10件を選ぶと11件目のチェックボックスは選べない（disabled）。理由が文字で分かる（PG-2-21）', async () => {
    install();
    await openMain();
    await openCreate();
    const names = INTERFACE_CATALOG.interfaces.map((i) => i.name);
    for (const n of names.slice(0, 10)) fireEvent.click(await findInterfaceBox(n));
    const eleventh = await findInterfaceBox(names[10]!);
    expect(eleventh.disabled).toBe(true);
    expect(eleventh.checked).toBe(false);
    expect(text(detailPane())).toContain('10個まで選べます');
    // 1つ外すと選べるようになる
    fireEvent.click(await findInterfaceBox(names[0]!));
    await waitFor(() => expect(eleventh.disabled).toBe(false));
  });

  it('PG-2: 名前40文字（絵文字を含みコードポイントで40）・目的200文字・インターフェース10件ちょうどは送れる（PG-2-21）', async () => {
    const api = install();
    await openMain();
    await openCreate();
    const name = `😀${'あ'.repeat(39)}`;
    const names = INTERFACE_CATALOG.interfaces.map((i) => i.name).slice(0, 10);
    await fill(name, 'い'.repeat(200), names);
    fireEvent.click(submitButton());
    await waitFor(() => expect(api.callsOf(PATH2.createGroup)).toHaveLength(1));
    const body = api.callsOf(PATH2.createGroup)[0]!.body as { name: string; interfaceIds: string[] };
    expect(body.name).toBe(name);
    expect(body.interfaceIds).toHaveLength(10);
  });
});

describe('送信の失敗と二重送信（PG-2-22）', () => {
  const failures: [string, () => Response | 'unreachable', string][] = [
    ['400', () => apiError(400, 'VALIDATION_ERROR', '入力が正しくありません'), '入力が正しくありません'],
    ['503', () => ERR.dbUnavailable(), 'データベースに接続できません'],
    ['API_UNREACHABLE', () => 'unreachable', UNREACHABLE_MESSAGE],
  ];
  for (const [label, reply, message] of failures) {
    it(`PG-2: POST が ${label} → 「${message}」を表示し、入力した値が残り、もう一度送れる（PG-2-22）`, async () => {
      const api = install();
      api.on(PATH2.createGroup, () => reply());
      await openMain();
      await openCreate();
      await fill('新しい会', '一行目\n二行目', ['データ分析']);
      fireEvent.click(submitButton());
      await waitFor(() => expect(alertsText()).toContain(message));
      expect(nameInput().value).toBe('新しい会');
      expect(purposeInput().value).toBe('一行目\n二行目');
      expect((await findInterfaceBox('データ分析')).checked).toBe(true);
      expect(submitButton().getAttribute('aria-disabled')).not.toBe('true');
      api.on(PATH2.createGroup, json(201, GROUP_CREATED));
      fireEvent.click(submitButton());
      await waitFor(() => expect(api.callsOf(PATH2.createGroup)).toHaveLength(2));
      await waitForDetailTitle('ピアグループの詳細');
    });
  }

  it('PG-2: 送信中にもう一度押しても POST は1回。送信中のボタンは aria-disabled で disabled 属性を持たない（PG-2-22・app-shell.md §5）', async () => {
    const api = install();
    const later = deferred();
    api.on(PATH2.createGroup, () => later.promise);
    await openMain();
    await openCreate();
    await fill('新しい会', '目的', ['データ分析']);
    fireEvent.click(submitButton());
    await waitFor(() => expect(submitButton().getAttribute('aria-disabled')).toBe('true'));
    expect(submitButton().hasAttribute('disabled')).toBe(false);
    expect(text(submitButton())).toBe('作っています…');
    fireEvent.click(submitButton());
    fireEvent.submit(submitButton().closest('form')!);
    await settle();
    expect(api.callsOf(PATH2.createGroup)).toHaveLength(1);
    await act(async () => {
      later.resolve(json(201, GROUP_CREATED));
    });
    await waitForDetailTitle('ピアグループの詳細');
  });
});

describe('インターフェースの一覧の読み込みの失敗（PG-2-23）', () => {
  const failures: [string, () => Response | 'unreachable', string][] = [
    ['503', () => ERR.dbUnavailable(), 'データベースに接続できません'],
    ['API_UNREACHABLE', () => 'unreachable', UNREACHABLE_MESSAGE],
  ];
  for (const [label, reply, message] of failures) {
    it(`PG-2: GET /interfaces が ${label} → 「${message}」を表示し、読み込み中のまま止まらず、「もう一度読み込む」で読み直せる（PG-2-23）`, async () => {
      const api = install();
      api.on(PATH2.interfaces, () => reply());
      await openMain();
      await openCreate();
      await waitFor(() => expect(text(detailPane())).toContain(message));
      expect(text(detailPane())).not.toContain('インターフェースを読み込み中…');
      expect(within(detailPane()).queryAllByRole('checkbox')).toHaveLength(0);
      api.on(PATH2.interfaces, json(200, INTERFACE_CATALOG));
      fireEvent.click(within(detailPane()).getByRole('button', { name: 'もう一度読み込む' }));
      await findInterfaceBox('データ分析');
      expect(api.callsOf(PATH2.interfaces)).toHaveLength(2);
      // 名前・目的の欄は一覧の読み込みと関係なく使える
      setValue(nameInput(), '新しい会');
      expect(nameInput().value).toBe('新しい会');
    });
  }

  it('PG-2: 一覧の読み込みが失敗している間に「作る」を押しても POST を呼ばない（peer-group.md §2.5）（PG-2-23）', async () => {
    const api = install();
    api.on(PATH2.interfaces, () => ERR.dbUnavailable());
    await openMain();
    await openCreate();
    await waitFor(() => expect(text(detailPane())).toContain('データベースに接続できません'));
    setValue(nameInput(), '新しい会');
    setValue(purposeInput(), '目的');
    fireEvent.click(submitButton());
    await within(detailPane()).findByText('インターフェースを読み込めなかったため', { exact: false });
    await settle();
    expect(api.callsOf(PATH2.createGroup)).toHaveLength(0);
  });
});

describe('作った後の図（PG-2-20 の補足）', () => {
  it('PG-2: 取り直した図に、作ったグループのノードと、自分との所属の線がある（PG-2-20・PG-6-20）', async () => {
    const api = install();
    await openMain();
    api.on(PATH.network('self'), json(200, NETWORK_SELF_WITH_CREATED));
    await openCreate();
    await fill('新しい会', '目的', ['地域を元気にしたい']);
    fireEvent.click(submitButton());
    await waitFor(() => expect(latestCy().$id(GROUP_ID.created).length).toBe(1));
    const cy = latestCy();
    expect(cy.$id(GROUP_ID.created).data('isGroup')).toBe(true);
    const lines = cy.edges('[?isMembership]');
    expect(lines).toHaveLength(1);
    expect(lines[0]!.data('source')).toBe(GROUP_ID.created);
    expect(lines[0]!.data('target')).toBe(ID.self);
    // 前の図（NETWORK_SELF）の人はそのまま
    expect(cy.nodes('[hop]')).toHaveLength(NETWORK_SELF.nodes.length);
  });
});
