// ピアの詳細の「つながる」の欄（ピアどうしの申請・取り消し・承認・辞退）と、入っているピアグループ・つながりの多さの画面のテスト。
// 受入条件 S3-1-20〜S3-1-23・S3-2-22（ピアの詳細から承認）・S3-3-20・FB2-5-20、読み替え S1-3-20（つながりの多さ）
// 画面仕様: docs/design/ui/connections.md §2（欄・申請中の箱・届いている箱・フォーム・結果の文）・§7、detail-pane.md §9.1〜§9.5
// 詳細の応答は test/fixtures.ts の detailWith で Sprint 3 の項目（pendingRequest・groups・hop）を差し替えて作る
import { act, cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ERR, UNREACHABLE_MESSAGE, apiError, deferred, json, stubMatchMedia } from './test/fake-api';
import {
  GROUP_ID,
  GROUP_NAME,
  ID,
  ME,
  NAME,
  NETWORK_SELF,
  PATH,
  PATH2,
  PATH3,
  REQUEST_AT,
  REQUEST_ID,
  connectionRequestBody,
  detailWith,
  installLoggedInWithGroups,
} from './test/fixtures';
import { resetCreated } from './test/cy-registry';
import {
  connectAlertText,
  connectButton,
  connectResult,
  connectSection,
  connectStateText,
  findConnectButton,
  mustConnectSection,
  openRequestForm,
} from './test/connect-screen';
import { badgeText, findDetailHeading, settle } from './test/groups-screen';
import { detailPane, detailStatus, findDetailName, openMain, selectFromList, text } from './test/screen';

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

const SATO_GROUPS = [
  { id: GROUP_ID.bousai, name: GROUP_NAME.bousai, memberCount: 4 },
  { id: GROUP_ID.kodomo, name: GROUP_NAME.kodomo, memberCount: 2 },
];

const OUTGOING = {
  id: REQUEST_ID.toSato,
  direction: 'outgoing' as const,
  message: '子ども食堂の\n取り組みについて',
  createdAt: REQUEST_AT,
};
const INCOMING = {
  id: REQUEST_ID.fromSato,
  direction: 'incoming' as const,
  message: 'よろしくお願いします',
  createdAt: REQUEST_AT,
};

/** 佐藤 花子 の詳細を差し替えて開く */
async function openSato(patch: Parameters<typeof detailWith>[1] = {}) {
  const api = installLoggedInWithGroups();
  api.on(PATH.detail('sato'), json(200, detailWith('sato', patch)));
  await openMain();
  await selectFromList('sato');
  await findDetailName('sato');
  return api;
}

function messageBox(): HTMLTextAreaElement {
  return within(mustConnectSection()).getByLabelText(/^メッセージ/) as HTMLTextAreaElement;
}

function sendButton(): HTMLElement {
  return within(mustConnectSection()).getByRole('button', { name: /^(申請を送る|送っています…)$/ });
}

describe('「つながる」の欄の出し分け（connections.md §2.1。S3-1-20）', () => {
  it('S3-1: 相手が自分でなく、hop が 1 でなく、pendingRequest が null → 「つながりを申請する」がある。欄は名前のすぐ下で「この人のつながりを見る」より前（S3-1-20）', async () => {
    await openSato();
    const btn = await findConnectButton('つながりを申請する');
    expect(btn.getAttribute('aria-expanded')).toBe('false');
    const sec = mustConnectSection();
    const network = within(detailPane()).getByRole('button', { name: 'この人のつながりを見る' });
    expect(sec.compareDocumentPosition(network) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(sec).getByRole('heading', { name: 'つながる' })).toBeTruthy();
  });

  it('S3-1: pendingRequest.direction が outgoing → 申請中と分かり（「佐藤 花子さんに、つながりを申請しています。」とメッセージ）、「申請を取り消す」がある。「つながりを申請する」は無い（S3-1-20）', async () => {
    await openSato({ pendingRequest: OUTGOING });
    await findConnectButton('申請を取り消す');
    expect(connectStateText()).toBe(`${NAME.sato}さんに、つながりを申請しています。`);
    expect(text(mustConnectSection())).toContain('子ども食堂の');
    expect(connectButton('つながりを申請する')).toBeNull();
    expect(mustConnectSection().querySelector('.connect__box')?.getAttribute('data-state')).toBe('outgoing');
  });

  it('S3-1: pendingRequest.direction が incoming → 申請が届いていることとメッセージが分かり、「承認する」「辞退する」がある（S3-1-20）', async () => {
    await openSato({ pendingRequest: INCOMING });
    await findConnectButton('承認する');
    expect(connectButton('辞退する')).not.toBeNull();
    expect(connectStateText()).toBe(`${NAME.sato}さんから、つながりの申請が届いています。`);
    expect(text(mustConnectSection())).toContain('よろしくお願いします');
    expect(connectButton('つながりを申請する')).toBeNull();
  });

  it('S3-1: メッセージが空の申請 →「（メッセージはありません）」（connections.md §2.1）（S3-1-20）', async () => {
    await openSato({ pendingRequest: { ...INCOMING, message: '' } });
    await findConnectButton('承認する');
    expect(text(mustConnectSection())).toContain('（メッセージはありません）');
  });

  it('S3-1: hop が 1 → つながっていることが分かり（「あなたと鈴木 一郎さんはつながっています。」）、申請の操作は無い。「ピアグループとして申請する」は残る（S3-1-20・PG-7-31）', async () => {
    installLoggedInWithGroups();
    await openMain();
    await selectFromList('suzuki');
    await findDetailName('suzuki');
    await findConnectButton('ピアグループとして申請する');
    expect(connectStateText()).toBe(`あなたと${NAME.suzuki}さんはつながっています。`);
    expect(connectButton('つながりを申請する')).toBeNull();
  });

  it('S3-1: 自分の詳細 → 「つながる」の欄ごと出さない（申請の操作は無い）（S3-1-20）', async () => {
    installLoggedInWithGroups();
    await openMain();
    await selectFromList('self');
    await findDetailName('self');
    await settle();
    expect(connectSection()).toBeNull();
    expect(within(detailPane()).queryByRole('button', { name: 'つながりを申請する' })).toBeNull();
  });
});

describe('申請を送る（connections.md §2.2・§2.3。S3-1-20・S3-1-22・S3-1-23）', () => {
  it('S3-1: 「つながりを申請する」を押すとフォームが開き（aria-expanded true）、フォーカスがメッセージの欄へ移る（S3-1-20）', async () => {
    await openSato();
    const box = await openRequestForm();
    expect(connectButton('つながりを申請する')?.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(box);
  });

  it('S3-1: メッセージを入れて送る → POST /connection-requests が toPeerId と入れたメッセージで1回（送信中にもう一度押しても1回）。201 pending → 応答から申請中の箱を作り、GET /peers/{id} を呼び直さない。結果の文にフォーカス（S3-1-20）', async () => {
    const api = await openSato();
    const res = deferred();
    api.on(PATH3.request, () => res.promise);
    const box = await openRequestForm();
    fireEvent.change(box, { target: { value: 'よろしくお願いします' } });
    fireEvent.click(sendButton());
    await waitFor(() => expect(text(sendButton())).toBe('送っています…'));
    fireEvent.click(sendButton());
    await settle();
    expect(api.callsOf(PATH3.request)).toHaveLength(1);
    expect(api.callsOf(PATH3.request)[0]!.body).toEqual({ toPeerId: ID.sato, message: 'よろしくお願いします' });
    res.resolve(json(201, connectionRequestBody(REQUEST_ID.toSato, 'self', 'sato', 'pending', 'よろしくお願いします')));
    await findConnectButton('申請を取り消す');
    expect(connectStateText()).toBe(`${NAME.sato}さんに、つながりを申請しています。`);
    expect(text(connectResult())).toBe(`つながりを申請しました。${NAME.sato}さんの返事を待っています。`);
    expect(document.activeElement).toBe(connectResult());
    expect(api.callsOf(PATH.detail('sato'))).toHaveLength(1);
    expect(connectButton('つながりを申請する')).toBeNull();
  });

  it('S3-1: 送信中の「申請を送る」は主ボタン（class button-main）で aria-disabled="true"（disabled 属性ではない）、「やめる」は副ボタン（button-sub）で aria-disabled="true"（S3-1-23）', async () => {
    const api = await openSato();
    const res = deferred();
    api.on(PATH3.request, () => res.promise);
    await openRequestForm();
    fireEvent.click(sendButton());
    await waitFor(() => expect(sendButton().getAttribute('aria-disabled')).toBe('true'));
    expect(sendButton().classList.contains('button-main')).toBe(true);
    expect(sendButton().hasAttribute('disabled')).toBe(false);
    const cancel = within(mustConnectSection()).getByRole('button', { name: 'やめる' });
    expect(cancel.classList.contains('button-sub')).toBe(true);
    expect(cancel.getAttribute('aria-disabled')).toBe('true');
    res.resolve(json(201, connectionRequestBody(REQUEST_ID.toSato, 'self', 'sato', 'pending')));
    await findConnectButton('申請を取り消す');
  });

  it('S3-1: 201 accepted（相互の申請の自動成立）→「佐藤 花子さんからも申請が届いていたので、すぐにつながりました。」。詳細を読み込み中を出さずに取り直し（GET /peers/<id> が2回目）、つながっている見た目になる。図（network）と GET /me も取り直す（S3-1-20）', async () => {
    const api = await openSato();
    api.on(PATH3.request, json(201, connectionRequestBody(REQUEST_ID.toSato, 'self', 'sato', 'accepted')));
    const again = deferred();
    api.on(PATH.detail('sato'), () => again.promise);
    const meBefore = api.callsOf(PATH.me).length;
    const netBefore = api.callsOf(PATH.network('self')).length;
    await openRequestForm();
    fireEvent.click(sendButton());
    await waitFor(() =>
      expect(text(connectResult())).toBe(`${NAME.sato}さんからも申請が届いていたので、すぐにつながりました。`),
    );
    await waitFor(() => expect(api.callsOf(PATH.detail('sato'))).toHaveLength(2));
    // 取り直しの間も今の詳細を出したまま（読み込み中を出さない。detail-pane.md §9.3）
    expect(text(detailStatus())).not.toContain('読み込み中');
    expect(within(detailPane()).getByRole('heading', { level: 3, name: new RegExp(NAME.sato) })).toBeTruthy();
    again.resolve(json(200, detailWith('sato', { hop: 1, degree: 7 })));
    await waitFor(() => expect(connectStateText()).toBe(`あなたと${NAME.sato}さんはつながっています。`));
    await waitFor(() => expect(api.callsOf(PATH.network('self')).length).toBe(netBefore + 1));
    await waitFor(() => expect(api.callsOf(PATH.me).length).toBeGreaterThan(meBefore));
  });

  it('S3-1: メッセージが空でも送れる（本文の message は空文字）（S3-1-22）', async () => {
    const api = await openSato();
    api.on(PATH3.request, json(201, connectionRequestBody(REQUEST_ID.toSato, 'self', 'sato', 'pending')));
    await openRequestForm();
    fireEvent.click(sendButton());
    await waitFor(() => expect(api.callsOf(PATH3.request)).toHaveLength(1));
    const body = api.callsOf(PATH3.request)[0]!.body as { toPeerId: string; message?: string };
    expect(body.toPeerId).toBe(ID.sato);
    expect(body.message ?? '').toBe('');
  });

  it('S3-1: 200文字（コードポイント。絵文字を含む）まで送れる。文字数「200 / 200文字」（S3-1-22）', async () => {
    const api = await openSato();
    api.on(PATH3.request, json(201, connectionRequestBody(REQUEST_ID.toSato, 'self', 'sato', 'pending')));
    const box = await openRequestForm();
    const msg = `😀${'あ'.repeat(199)}`;
    expect([...msg]).toHaveLength(200);
    fireEvent.change(box, { target: { value: msg } });
    expect(text(mustConnectSection().querySelector('#connect-message-count'))).toBe('200 / 200文字');
    fireEvent.click(sendButton());
    await waitFor(() => expect(api.callsOf(PATH3.request)).toHaveLength(1));
    expect((api.callsOf(PATH3.request)[0]!.body as { message: string }).message).toBe(msg);
  });

  it('S3-1: 201文字は送れない（POST を呼ばない）。理由が文字で分かり（「メッセージは200文字までです（今 201文字）」）、欄に aria-invalid="true"・フォーカスはメッセージの欄（S3-1-22）', async () => {
    const api = await openSato();
    const box = await openRequestForm();
    fireEvent.change(box, { target: { value: 'あ'.repeat(201) } });
    expect(text(mustConnectSection().querySelector('#connect-message-count'))).toContain('201 / 200文字');
    fireEvent.click(sendButton());
    await settle();
    expect(api.callsOf(PATH3.request)).toHaveLength(0);
    expect(text(mustConnectSection().querySelector('#connect-message-error'))).toBe(
      'メッセージは200文字までです（今 201文字）',
    );
    expect(messageBox().getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(messageBox());
  });

  it('S3-1: 「やめる」でフォームを閉じ、フォーカスは「つながりを申請する」へ（connections.md §2.2）（S3-1-20）', async () => {
    await openSato();
    await openRequestForm();
    fireEvent.click(within(mustConnectSection()).getByRole('button', { name: 'やめる' }));
    const opener = await findConnectButton('つながりを申請する');
    expect(opener.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(opener);
  });
});

describe('申請の失敗（connections.md §2.3。S3-1-21）', () => {
  const plain: [string, () => Response, string][] = [
    [
      '409 REQUEST_SELF',
      () => apiError(409, 'REQUEST_SELF', '自分自身とはつながれません'),
      '自分自身とはつながれません',
    ],
    ['404 PEER_NOT_FOUND', () => ERR.peerNotFound(), '指定された人が見つかりません'],
  ];
  for (const [label, reply, message] of plain) {
    it(`S3-1: ${label} → 応答の message「${message}」を表示し、フォームはそのまま（S3-1-21）`, async () => {
      const api = await openSato();
      api.on(PATH3.request, reply);
      await openRequestForm();
      fireEvent.click(sendButton());
      await waitFor(() => expect(connectAlertText()).toContain(message));
      expect(sendButton()).toBeTruthy();
    });
  }

  it('S3-1: 409 ALREADY_CONNECTED → message を表示し、詳細を取り直して「つながっています」になる（S3-1-21）', async () => {
    const api = await openSato();
    api.on(PATH3.request, apiError(409, 'ALREADY_CONNECTED', 'すでにつながっています'));
    await openRequestForm();
    api.on(PATH.detail('sato'), json(200, detailWith('sato', { hop: 1 })));
    fireEvent.click(sendButton());
    await waitFor(() => expect(connectAlertText()).toContain('すでにつながっています'));
    await waitFor(() => expect(connectStateText()).toBe(`あなたと${NAME.sato}さんはつながっています。`));
    expect(api.callsOf(PATH.detail('sato'))).toHaveLength(2);
  });

  it('S3-1: 409 REQUEST_ALREADY_PENDING → message を表示し、その人の詳細を取り直して申請中の見た目にする（打ち切りの後の送り直し。ADR 0010 の 6）（S3-1-21）', async () => {
    const api = await openSato();
    api.on(PATH3.request, apiError(409, 'REQUEST_ALREADY_PENDING', 'この相手との申請が返事を待っています'));
    await openRequestForm();
    api.on(PATH.detail('sato'), json(200, detailWith('sato', { pendingRequest: OUTGOING })));
    fireEvent.click(sendButton());
    await waitFor(() => expect(connectAlertText()).toContain('この相手との申請が返事を待っています'));
    await findConnectButton('申請を取り消す');
    expect(api.callsOf(PATH.detail('sato'))).toHaveLength(2);
  });

  it('S3-1: 409 REQUEST_ALREADY_PENDING で取り直すと相手から届いていた → 届いている見た目（承認・辞退）になる（S3-1-21）', async () => {
    const api = await openSato();
    api.on(PATH3.request, apiError(409, 'REQUEST_ALREADY_PENDING', 'この相手との申請が返事を待っています'));
    await openRequestForm();
    api.on(PATH.detail('sato'), json(200, detailWith('sato', { pendingRequest: INCOMING })));
    fireEvent.click(sendButton());
    await findConnectButton('承認する');
  });

  const retry: [string, () => Response | 'unreachable', string][] = [
    ['503 DB_UNAVAILABLE', () => ERR.dbUnavailable(), 'データベースに接続できません'],
    ['API_UNREACHABLE', () => 'unreachable', UNREACHABLE_MESSAGE],
  ];
  for (const [label, reply, message] of retry) {
    it(`S3-1: ${label} → 「${message}」を表示し、入れたメッセージが残り、もう一度送れる（S3-1-21）`, async () => {
      const api = await openSato();
      api.on(PATH3.request, reply);
      const box = await openRequestForm();
      fireEvent.change(box, { target: { value: '残るメッセージ' } });
      fireEvent.click(sendButton());
      await waitFor(() => expect(connectAlertText()).toContain(message));
      expect(messageBox().value).toBe('残るメッセージ');
      expect(sendButton().getAttribute('aria-disabled')).not.toBe('true');
      api.on(
        PATH3.request,
        json(201, connectionRequestBody(REQUEST_ID.toSato, 'self', 'sato', 'pending', '残るメッセージ')),
      );
      fireEvent.click(sendButton());
      await findConnectButton('申請を取り消す');
      expect(api.callsOf(PATH3.request)).toHaveLength(2);
    });
  }
});

describe('申請を取り消す（connections.md §2.4。S3-3-20）', () => {
  it('S3-3: 「申請を取り消す」→ cancel が1回（送信中にもう一度押しても1回）。成功後に「つながりを申請する」に戻り（もう一度申請できる）、結果の文にフォーカス（S3-3-20）', async () => {
    const api = await openSato({ pendingRequest: OUTGOING });
    const res = deferred();
    api.on(PATH3.cancel(REQUEST_ID.toSato), () => res.promise);
    const btn = await findConnectButton('申請を取り消す');
    fireEvent.click(btn);
    await waitFor(() =>
      expect(connectButton(/^(申請を取り消す|取り消しています…)$/)?.getAttribute('aria-disabled')).toBe('true'),
    );
    const busy = connectButton(/^(申請を取り消す|取り消しています…)$/)!;
    expect(busy.classList.contains('button-sub')).toBe(true);
    fireEvent.click(busy);
    await settle();
    expect(api.callsOf(PATH3.cancel(REQUEST_ID.toSato))).toHaveLength(1);
    res.resolve(json(200, connectionRequestBody(REQUEST_ID.toSato, 'self', 'sato', 'cancelled')));
    await findConnectButton('つながりを申請する');
    expect(text(connectResult())).toBe('申請を取り消しました。もう一度申請できます。');
    expect(document.activeElement).toBe(connectResult());
    expect(api.callsOf(PATH.detail('sato'))).toHaveLength(1);
  });

  it('S3-3: 409 REQUEST_NOT_PENDING → message を表示し、詳細を取り直す（相手が先に承認していれば「つながっています」）（S3-3-20）', async () => {
    const api = await openSato({ pendingRequest: OUTGOING });
    api.on(PATH3.cancel(REQUEST_ID.toSato), apiError(409, 'REQUEST_NOT_PENDING', 'この申請はすでに終わっています'));
    const btn = await findConnectButton('申請を取り消す');
    api.on(PATH.detail('sato'), json(200, detailWith('sato', { hop: 1 })));
    fireEvent.click(btn);
    await waitFor(() => expect(connectAlertText()).toContain('この申請はすでに終わっています'));
    await waitFor(() => expect(connectStateText()).toBe(`あなたと${NAME.sato}さんはつながっています。`));
  });

  for (const [label, reply, message] of [
    ['503', () => ERR.dbUnavailable(), 'データベースに接続できません'],
    ['API_UNREACHABLE', () => 'unreachable' as const, UNREACHABLE_MESSAGE],
  ] as const) {
    it(`S3-3: ${label} → message「${message}」、ボタンが戻ってもう一度押せる（S3-3-20）`, async () => {
      const api = await openSato({ pendingRequest: OUTGOING });
      api.on(PATH3.cancel(REQUEST_ID.toSato), reply);
      fireEvent.click(await findConnectButton('申請を取り消す'));
      await waitFor(() => expect(connectAlertText()).toContain(message));
      const again = await findConnectButton('申請を取り消す');
      expect(again.getAttribute('aria-disabled')).not.toBe('true');
      api.on(
        PATH3.cancel(REQUEST_ID.toSato),
        json(200, connectionRequestBody(REQUEST_ID.toSato, 'self', 'sato', 'cancelled')),
      );
      fireEvent.click(again);
      await findConnectButton('つながりを申請する');
      expect(api.callsOf(PATH3.cancel(REQUEST_ID.toSato))).toHaveLength(2);
    });
  }
});

describe('ピアの詳細から承認・辞退（connections.md §2.4。S3-2-22）', () => {
  it('S3-2: 「承認する」→ accept が1回。結果の文「佐藤 花子さんとつながりました。」にフォーカス、詳細を静かに取り直してつながっている見た目、図を読み込み中なしで取り直し、GET /me で件数を取り直す（S3-2-22）', async () => {
    const api = await openSato({ pendingRequest: INCOMING });
    api.on(
      PATH3.accept(REQUEST_ID.fromSato),
      json(200, connectionRequestBody(REQUEST_ID.fromSato, 'sato', 'self', 'accepted')),
    );
    api.on(PATH.me, json(200, { ...ME, unreadNotificationCount: 5 }));
    const netBefore = api.callsOf(PATH.network('self')).length;
    const btn = await findConnectButton('承認する');
    api.on(PATH.detail('sato'), json(200, detailWith('sato', { hop: 1, degree: 7 })));
    api.on(
      PATH.network('self'),
      json(200, {
        ...NETWORK_SELF,
        nodes: NETWORK_SELF.nodes.map((n) => (n.id === ID.sato ? { ...n, hop: 1 } : n)),
        edges: [
          ...NETWORK_SELF.edges,
          { source: [ID.self, ID.sato].sort()[0]!, target: [ID.self, ID.sato].sort()[1]!, strength: 0.5 },
        ],
      }),
    );
    fireEvent.click(btn);
    await waitFor(() => expect(text(connectResult())).toBe(`${NAME.sato}さんとつながりました。`));
    expect(api.callsOf(PATH3.accept(REQUEST_ID.fromSato))).toHaveLength(1);
    await waitFor(() => expect(connectStateText()).toBe(`あなたと${NAME.sato}さんはつながっています。`));
    await waitFor(() => expect(api.callsOf(PATH.network('self')).length).toBe(netBefore + 1));
    await waitFor(() => expect(badgeText()).toBe('5'));
  });

  it('S3-2: 「辞退する」→ decline が1回。pendingRequest を null にして「つながりを申請する」に戻り（応答から作る）、結果の文「佐藤 花子さんの申請を辞退しました。」（S3-2-22）', async () => {
    const api = await openSato({ pendingRequest: INCOMING });
    api.on(
      PATH3.decline(REQUEST_ID.fromSato),
      json(200, connectionRequestBody(REQUEST_ID.fromSato, 'sato', 'self', 'declined')),
    );
    fireEvent.click(await findConnectButton('辞退する'));
    await findConnectButton('つながりを申請する');
    expect(text(connectResult())).toBe(`${NAME.sato}さんの申請を辞退しました。`);
    expect(api.callsOf(PATH3.decline(REQUEST_ID.fromSato))).toHaveLength(1);
  });

  it('S3-2: 送信中の「承認する」は主ボタン（button-main）、「辞退する」は副ボタン（button-sub）で、どちらも aria-disabled="true"（S3-1-23）', async () => {
    const api = await openSato({ pendingRequest: INCOMING });
    const res = deferred();
    api.on(PATH3.accept(REQUEST_ID.fromSato), () => res.promise);
    fireEvent.click(await findConnectButton('承認する'));
    const busy = await findConnectButton('承認しています…');
    expect(busy.classList.contains('button-main')).toBe(true);
    expect(busy.getAttribute('aria-disabled')).toBe('true');
    const decline = connectButton('辞退する')!;
    expect(decline.classList.contains('button-sub')).toBe(true);
    expect(decline.getAttribute('aria-disabled')).toBe('true');
    await act(async () => {
      res.resolve(json(200, connectionRequestBody(REQUEST_ID.fromSato, 'sato', 'self', 'accepted')));
    });
  });
});

describe('入っているピアグループ（detail-pane.md §9.2。FB2-5-20）', () => {
  it('FB2-5: ピアの詳細に入っているグループの名前が groups の順に出る。見出しは「入っているピアグループ（2個）」（FB2-5-20）', async () => {
    await openSato({ groups: SATO_GROUPS });
    const h = await within(detailPane()).findByRole('heading', { name: '入っているピアグループ（2個）' });
    const section = h.closest('section')!;
    const names = within(section)
      .getAllByRole('button')
      .map((b) => text(b));
    expect(names).toHaveLength(2);
    expect(names[0]).toContain(GROUP_NAME.bousai);
    expect(names[0]).toContain('（4人）');
    expect(names[1]).toContain(GROUP_NAME.kodomo);
  });

  it('FB2-5: 名前を選ぶと GET /peer-groups/<id> を1回呼んでグループの詳細に切り替わり、フォーカスは #detail-title（FB2-5-20）', async () => {
    const api = await openSato({ groups: SATO_GROUPS });
    const h = await within(detailPane()).findByRole('heading', { name: '入っているピアグループ（2個）' });
    fireEvent.click(within(h.closest('section')!).getByRole('button', { name: new RegExp(GROUP_NAME.kodomo) }));
    await waitFor(() => expect(api.callsOf(PATH2.group(GROUP_ID.kodomo))).toHaveLength(1));
    await findDetailHeading(GROUP_NAME.kodomo);
    await waitFor(() => expect(document.activeElement?.id).toBe('detail-title'));
  });

  it('FB2-5: キーボードだけで選べる（Tab で止まるボタンで、Enter で押せる）（FB2-5-20）', async () => {
    const user = userEvent.setup();
    const api = await openSato({ groups: SATO_GROUPS });
    const h = await within(detailPane()).findByRole('heading', { name: '入っているピアグループ（2個）' });
    const chip = within(h.closest('section')!).getByRole('button', { name: new RegExp(GROUP_NAME.bousai) });
    expect(chip.tagName).toBe('BUTTON');
    chip.focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(api.callsOf(PATH2.group(GROUP_ID.bousai))).toHaveLength(1));
    await findDetailHeading(GROUP_NAME.bousai);
  });

  it('FB2-5: groups が空なら、見出し「入っているピアグループ」と「どのピアグループにも入っていません」（FB2-5-20）', async () => {
    await openSato({ groups: [] });
    await within(detailPane()).findByRole('heading', { name: '入っているピアグループ' });
    expect(text(detailPane())).toContain('どのピアグループにも入っていません');
  });
});

describe('つながりの多さ（detail-pane.md §9.4。S1-3-20 の読み替え）', () => {
  function ddOf(label: string): string {
    const dt = [...detailPane().querySelectorAll('dt')].find((d) => text(d) === label);
    if (!dt) throw new Error(`項目「${label}」がありません`);
    return text(dt.nextElementSibling);
  }

  it('S1-3: プロフィールの dt が「つながりの多さ」、dd が数（例 6）と補足「人とのつながりと、ピアグループとの接続を合わせた数です」（S1-3-20）', async () => {
    await openSato({ degree: 6 });
    expect(ddOf('つながりの多さ')).toMatch(/^6(\s|$)/);
    expect(ddOf('つながりの多さ')).toContain('人とのつながりと、ピアグループとの接続を合わせた数です');
    expect(text(detailPane())).not.toContain('直接 6人');
  });

  it('S1-3: degree 0 の時も「0」（空欄にしない）（S1-3-20）', async () => {
    await openSato({ degree: 0 });
    expect(ddOf('つながりの多さ')).toMatch(/^0(\s|$)/);
  });
});
