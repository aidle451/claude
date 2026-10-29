// ピアグループの Sprint 3 の小さな直しの画面のテスト（名前の重複・返事待ちの誘い・誘いの 409・作った直後の Tab）。
// 受入条件 FB2-1-20・FB2-2-20・PG-7-35 (1)・T3-2-01
// 画面仕様: docs/design/ui/peer-group.md §7.2（返事待ちの誘い）・§7.3（仲間を誘う）・§7.4（作った直後の Tab）・§7.5（名前の重複）
import { act, cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UNREACHABLE_MESSAGE, apiError, deferred, json, stubMatchMedia } from './test/fake-api';
import {
  GROUP_BOUSAI,
  GROUP_CREATED,
  GROUP_ID,
  GROUP_KODOMO,
  GROUP_NAME,
  ID,
  INTERFACE_CATALOG,
  NAME,
  NETWORK_SELF,
  NETWORK_SELF_WITH_CREATED,
  PATH,
  PATH2,
  PEERS,
  THIS_YEAR_JST,
  installLoggedInWithGroups,
  invitationBody,
  summary,
} from './test/fixtures';
import { resetCreated } from './test/cy-registry';
import {
  findDetailHeading,
  findInterfaceBox,
  findInviteRow,
  inviteDetails,
  nameInput,
  openCreate,
  openInvite,
  purposeInput,
  selectGroupFromList,
  setValue,
  settle,
  submitButton,
  waitForDetailTitle,
} from './test/groups-screen';
import { detailPane, openMain, text } from './test/screen';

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

const NAME_TAKEN = '同じ名前のピアグループがあります';

function formAlertText(): string {
  return text(detailPane().querySelector('.form-alert'));
}

function nameErrorText(): string {
  return text(detailPane().querySelector('#group-name-error'));
}

async function fillAndSubmit(name: string) {
  setValue(nameInput(), name);
  setValue(purposeInput(), '目的');
  const box = await findInterfaceBox('地域を元気にしたい');
  if (!box.checked) fireEvent.click(box);
  submitButton().focus();
  fireEvent.click(submitButton());
}

describe('名前の重複（peer-group.md §7.5。FB2-1-20）', () => {
  it('FB2-1: (a) POST /peer-groups が 409 PEER_GROUP_NAME_TAKEN → 名前の欄のエラーに応答の message が出て、名前の欄に aria-invalid="true"、フォーカスは名前の欄。送信のエラー表示は空。入力した値が残る（FB2-1-20）', async () => {
    const api = installLoggedInWithGroups();
    api.on(PATH2.createGroup, apiError(409, 'PEER_GROUP_NAME_TAKEN', NAME_TAKEN));
    await openMain();
    await openCreate();
    await fillAndSubmit(GROUP_NAME.bousai);
    await waitFor(() => expect(nameErrorText()).toContain(NAME_TAKEN));
    expect(nameInput().getAttribute('aria-invalid')).toBe('true');
    await waitFor(() => expect(document.activeElement).toBe(nameInput()));
    expect(formAlertText()).toBe('');
    expect(nameInput().value).toBe(GROUP_NAME.bousai);
    expect(purposeInput().value).toBe('目的');
  });

  it('FB2-1: (a) 名前を書き換えるとエラーと aria-invalid が消え、直して送り直せる（FB2-1-20）', async () => {
    const api = installLoggedInWithGroups();
    api.on(PATH2.createGroup, apiError(409, 'PEER_GROUP_NAME_TAKEN', NAME_TAKEN));
    api.on(PATH.network('self'), json(200, NETWORK_SELF_WITH_CREATED));
    await openMain();
    await openCreate();
    await fillAndSubmit(GROUP_NAME.bousai);
    await waitFor(() => expect(nameErrorText()).toContain(NAME_TAKEN));
    setValue(nameInput(), '新しい会');
    await waitFor(() => expect(nameErrorText()).not.toContain(NAME_TAKEN));
    expect(nameInput().getAttribute('aria-invalid')).not.toBe('true');
    api.on(PATH2.createGroup, json(201, GROUP_CREATED));
    fireEvent.click(submitButton());
    await waitForDetailTitle('ピアグループの詳細');
    expect(api.callsOf(PATH2.createGroup)).toHaveLength(2);
    expect((api.callsOf(PATH2.createGroup)[1]!.body as { name: string }).name).toBe('新しい会');
  });

  it('FB2-1: (b) 直前の「作る」が API_UNREACHABLE で、同じ名前で「作る」→ 409 → 送信のエラー表示に応答の message と「作れたか確かめる」が出る（フォーカスは「作る」に残る）（FB2-1-20）', async () => {
    const api = installLoggedInWithGroups();
    api.on(PATH2.createGroup, () => 'unreachable');
    await openMain();
    await openCreate();
    await fillAndSubmit('新しい会');
    await waitFor(() => expect(formAlertText()).toContain(UNREACHABLE_MESSAGE));
    api.on(PATH2.createGroup, apiError(409, 'PEER_GROUP_NAME_TAKEN', NAME_TAKEN));
    submitButton().focus();
    fireEvent.click(submitButton());
    await waitFor(() => expect(formAlertText()).toContain(NAME_TAKEN));
    expect(within(detailPane()).getByRole('button', { name: '作れたか確かめる' })).toBeTruthy();
    expect(document.activeElement).toBe(submitButton());
    expect(nameInput().getAttribute('aria-invalid')).toBe('true');
    // 欄のエラーの文は出さない（上と重ねて読ませない）
    expect(nameErrorText()).not.toContain(NAME_TAKEN);
  });

  it('FB2-1: (b) 「作れたか確かめる」を押すと自分を中心にした network を1回呼び、その名前のグループが見つからない時は「あなたが作ったピアグループではありませんでした」を含む文が出る（FB2-1-20）', async () => {
    const api = installLoggedInWithGroups();
    api.on(PATH2.createGroup, () => 'unreachable');
    await openMain();
    await openCreate();
    await fillAndSubmit('新しい会');
    await waitFor(() => expect(formAlertText()).toContain(UNREACHABLE_MESSAGE));
    api.on(PATH2.createGroup, apiError(409, 'PEER_GROUP_NAME_TAKEN', NAME_TAKEN));
    fireEvent.click(submitButton());
    const check = await within(detailPane()).findByRole('button', { name: '作れたか確かめる' });
    api.on(PATH.network('self'), json(200, NETWORK_SELF));
    const before = api.callsOf(PATH.network('self')).length;
    fireEvent.click(check);
    await waitFor(() => expect(api.callsOf(PATH.network('self'))).toHaveLength(before + 1));
    await waitFor(() =>
      expect(text(detailPane().querySelector('.form-check-result'))).toContain(
        'あなたが作ったピアグループではありませんでした',
      ),
    );
    expect(text(detailPane().querySelector('.form-check-result'))).toContain('「新しい会」');
  });

  it('FB2-1: 直前の API_UNREACHABLE と違う名前で送った時の 409 は (a) の形（名前の欄のエラー）（peer-group.md §7.5）（FB2-1-20）', async () => {
    const api = installLoggedInWithGroups();
    api.on(PATH2.createGroup, () => 'unreachable');
    await openMain();
    await openCreate();
    await fillAndSubmit('新しい会');
    await waitFor(() => expect(formAlertText()).toContain(UNREACHABLE_MESSAGE));
    api.on(PATH2.createGroup, apiError(409, 'PEER_GROUP_NAME_TAKEN', NAME_TAKEN));
    setValue(nameInput(), GROUP_NAME.bousai);
    fireEvent.click(submitButton());
    await waitFor(() => expect(nameErrorText()).toContain(NAME_TAKEN));
    expect(within(detailPane()).queryByRole('button', { name: '作れたか確かめる' })).toBeNull();
  });
});

const PENDING_INVITE = {
  id: 'eeeeeeee-0000-4000-8000-000000000050',
  from: summary('suzuki'),
  to: summary('kimura'),
  createdAt: `${THIS_YEAR_JST}-10-27T00:00:00.000Z`,
};

/** 防災テックの会（自分はメンバー）に、木村 五郎への返事待ちの誘い（鈴木 一郎が誘った） */
async function openBousaiWithPending() {
  const api = installLoggedInWithGroups();
  api.on(PATH2.group(GROUP_ID.bousai), json(200, { ...GROUP_BOUSAI, pendingInvitations: [PENDING_INVITE] }));
  await openMain();
  await selectGroupFromList(GROUP_NAME.bousai);
  await findDetailHeading(GROUP_NAME.bousai);
  return api;
}

function pendingSection(): HTMLElement | null {
  const h = [...detailPane().querySelectorAll('h4')].find((x) => text(x).startsWith('返事待ちの誘い'));
  return h?.closest('section') ?? null;
}

describe('返事待ちの誘い（peer-group.md §7.2・§7.3。FB2-2-20）', () => {
  it('FB2-2: メンバーとしてグループの詳細を開く → 返事待ちの人が分かる（「返事待ちの誘い（1人）」・木村 五郎・「鈴木 一郎さんが誘いました」）（FB2-2-20）', async () => {
    await openBousaiWithPending();
    await waitFor(() => expect(pendingSection()).not.toBeNull());
    expect(text(pendingSection()!.querySelector('h4'))).toBe('返事待ちの誘い（1人）');
    expect(text(pendingSection())).toContain(NAME.kimura);
    expect(text(pendingSection())).toContain(`${NAME.suzuki}さんが誘いました`);
  });

  it('FB2-2: 誘う一覧で返事待ちの人は「返事待ち」と分かり、選べない（aria-disabled="true"、押しても POST を呼ばない）（FB2-2-20）', async () => {
    const api = await openBousaiWithPending();
    openInvite();
    const row = await findInviteRow(NAME.kimura);
    expect(text(row)).toContain('返事待ち');
    expect(row.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(row);
    await settle();
    expect(api.callsOf(PATH2.invite(GROUP_ID.bousai))).toHaveLength(0);
  });

  it('FB2-2: 誘いの 201 の後、その人がすぐ返事待ちとして出る — 誘う一覧のその行が「返事待ち」になり（「誘いました」を置き換え）、返事待ちの誘いの欄に応答から足す（GET /peer-groups/{id} を呼ばない）（FB2-2-20・PG-4-21 の読み替え）（FB2-2-20）', async () => {
    const api = await openBousaiWithPending();
    api.on(
      PATH2.invite(GROUP_ID.bousai),
      json(201, invitationBody('eeeeeeee-0000-4000-8000-000000000099', 'bousai', 'self', 'sato', 'pending', 2)),
    );
    openInvite();
    fireEvent.click(await findInviteRow(NAME.sato));
    await within(inviteDetails()!).findByText(`${NAME.sato}さんを誘いました。返事を待っています。`);
    const row = await findInviteRow(NAME.sato);
    expect(text(row)).toContain('返事待ち');
    expect(text(row)).not.toContain('誘いました');
    expect(row.getAttribute('aria-disabled')).toBe('true');
    await waitFor(() => expect(text(pendingSection()!.querySelector('h4'))).toBe('返事待ちの誘い（2人）'));
    expect(text(pendingSection())).toContain(NAME.sato);
    expect(text(pendingSection())).toContain('あなたが誘いました');
    expect(api.callsOf(PATH2.group(GROUP_ID.bousai))).toHaveLength(1);
  });

  it('FB2-2: メンバーでない時は返事待ちの欄が出ない（FB2-2-20）', async () => {
    const api = installLoggedInWithGroups();
    api.on(PATH2.group(GROUP_ID.kodomo), json(200, GROUP_KODOMO));
    await openMain();
    await selectGroupFromList(GROUP_NAME.kodomo);
    await findDetailHeading(GROUP_NAME.kodomo);
    await settle();
    expect(pendingSection()).toBeNull();
  });

  it('FB2-2: 返事待ちが0人のメンバー →「返事待ちの誘い」と「返事待ちの誘いはありません。」（peer-group.md §7.2）（FB2-2-20）', async () => {
    installLoggedInWithGroups();
    await openMain();
    await selectGroupFromList(GROUP_NAME.bousai);
    await findDetailHeading(GROUP_NAME.bousai);
    await waitFor(() => expect(pendingSection()).not.toBeNull());
    expect(text(pendingSection()!.querySelector('h4'))).toBe('返事待ちの誘い');
    expect(text(pendingSection())).toContain('返事待ちの誘いはありません。');
  });
});

describe('誘いの 409 PENDING_REQUEST_WITH_GROUP（peer-group.md §7.3。PG-7-35 (1)）', () => {
  it('PG-7: 誘うと 409 PENDING_REQUEST_WITH_GROUP → 応答の message を表示し、一覧は使え、ほかの人を誘える。その人は「返事待ち」の見た目にならない（PG-7-35）', async () => {
    const message = 'このピアグループとの間に返事待ちの接続の申請があるため、メンバーに加われません';
    const api = installLoggedInWithGroups();
    api.on(PATH2.invite(GROUP_ID.bousai), (call) =>
      (call.body as { peerId: string }).peerId === ID.sato
        ? apiError(409, 'PENDING_REQUEST_WITH_GROUP', message)
        : json(201, invitationBody('eeeeeeee-0000-4000-8000-000000000098', 'bousai', 'self', 'tanaka', 'pending', 2)),
    );
    await openMain();
    await selectGroupFromList(GROUP_NAME.bousai);
    await findDetailHeading(GROUP_NAME.bousai);
    openInvite();
    fireEvent.click(await findInviteRow(NAME.sato));
    await waitFor(() => expect(text(inviteDetails()!.querySelector('[role="alert"]'))).toContain(message));
    const sato = await findInviteRow(NAME.sato);
    expect(text(sato)).not.toContain('返事待ち');
    expect(sato.getAttribute('aria-disabled')).not.toBe('true');
    fireEvent.click(await findInviteRow(NAME.tanaka));
    await within(inviteDetails()!).findByText(`${NAME.tanaka}さんを誘いました。返事を待っています。`);
    expect(api.callsOf(PATH2.invite(GROUP_ID.bousai))).toHaveLength(2);
  });
});

describe('作った直後の Tab（peer-group.md §7.4。T3-2-01）', () => {
  it('T3-2: 作成の 201 → 誘える人の一覧（GET /peers）の応答を遅らせたまま Tab → 読み込み中も絞り込みの入力欄（#invite-filter）があり、フォーカスが body に抜けずにその入力欄へ進む。読み込み中に入れた文字は、一覧が届いた後の絞り込みに効く（T3-2-01）', async () => {
    const user = userEvent.setup();
    const api = installLoggedInWithGroups();
    api.on(PATH2.interfaces, json(200, INTERFACE_CATALOG));
    api.on(PATH2.createGroup, json(201, GROUP_CREATED));
    await openMain();
    api.on(PATH.network('self'), json(200, NETWORK_SELF_WITH_CREATED));
    const peers = deferred();
    api.on(PATH.peers, () => peers.promise);
    await openCreate();
    setValue(nameInput(), '新しい会');
    setValue(purposeInput(), '目的');
    fireEvent.click(await findInterfaceBox('地域を元気にしたい'));
    fireEvent.click(submitButton());
    await waitForDetailTitle('ピアグループの詳細');
    const summaryEl = await waitFor(() => {
      const s = inviteDetails()?.querySelector('summary');
      expect(document.activeElement).toBe(s);
      return s!;
    });
    expect(summaryEl).toBeTruthy();
    // 一覧の読み込み中も入力欄がある
    const filter = await waitFor(() => {
      const el = detailPane().querySelector<HTMLInputElement>('#invite-filter');
      expect(el).not.toBeNull();
      return el!;
    });
    await user.tab();
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement).toBe(filter);
    await user.keyboard('佐藤');
    expect(filter.value).toBe('佐藤');
    await act(async () => {
      peers.resolve(json(200, PEERS));
    });
    await findInviteRow(NAME.sato);
    const rows = [...inviteDetails()!.querySelectorAll('button.peer-option')].map((b) => text(b));
    expect(rows.every((r) => r.startsWith(NAME.sato))).toBe(true);
    expect(rows).toHaveLength(1);
  });
});
