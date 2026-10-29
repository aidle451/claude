// Sprint 3 サイクル2 の直しの画面のテスト（「つながる」の欄）。
// (1) 承認の 200・相互の申請の自動成立の 201 の後に、詳細の静かな取り直しが失敗しても、「承認する」「辞退する」「つながりを申請する」が残らない
//     （総合レビュー C1 要修正6、動作確認 C1 不具合5。受入条件 S3-2-22「詳細はつながっている見た目になる」・S3-1-20「つながっていることが分かり、申請の操作は無い」）
// (2) メンバーが自分だけのグループからピアへ申請した時の結果の文に、相手側の形の賛否（「〜さんの返事を待っています。」）が出る
//     （動作確認 C1 不具合4、コードレビュー C1 低1。受入条件 PG-7-31、画面仕様 connections.md §4.3・§5 の「側がピア」の行）
// 画面仕様: docs/design/ui/connections.md §2.3・§2.4・§4.3・§5、detail-pane.md §9.3（静かな取り直しの失敗）
import { cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ERR, deferred, json, stubMatchMedia } from './test/fake-api';
import {
  GROUP_ID,
  GROUP_NAME,
  ID,
  NAME,
  PATH,
  PATH2,
  PATH3,
  REQUEST_AT,
  REQUEST_ID,
  connectionRequestBody,
  detailWith,
  groupEnd,
  groupRequest,
  installLoggedInWithGroups,
  peerEnd,
} from './test/fixtures';
import { resetCreated } from './test/cy-registry';
import {
  connectButton,
  connectResult,
  connectStateText,
  findConnectButton,
  mustConnectSection,
  openRequestForm,
} from './test/connect-screen';
import { findDetailHeading, selectGroupFromList, settle } from './test/groups-screen';
import { findDetailName, openMain, selectFromList, text } from './test/screen';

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

/** 詳細の静かな取り直しの失敗の2通り（応答のある失敗と、API に届かない失敗） */
const REFRESH_FAILURES: [string, () => Response | 'unreachable'][] = [
  ['503 DB_UNAVAILABLE', () => ERR.dbUnavailable()],
  ['API_UNREACHABLE', () => 'unreachable'],
];

/** つながった後の「つながる」の欄に、申請・返事の操作が1つも無い */
function expectNoRequestActions() {
  for (const name of ['承認する', '辞退する', 'つながりを申請する', '申請を取り消す']) {
    expect(connectButton(name), `「${name}」が残っている`).toBeNull();
  }
}

describe('承認・自動成立の後に静かな取り直しが失敗しても、返事の操作が残らない（総合レビュー C1 要修正6。S3-2-22・S3-1-20）', () => {
  for (const [label, reply] of REFRESH_FAILURES) {
    it(`S3-2: ピアの詳細で「承認する」→ accept 200 accepted、その後の GET /peers/<id> が ${label} → 結果の文「佐藤 花子さんとつながりました。」、欄は「つながっています」で、「承認する」「辞退する」「つながりを申請する」が無い（S3-2-22）`, async () => {
      const api = await openSato({ pendingRequest: INCOMING });
      api.on(
        PATH3.accept(REQUEST_ID.fromSato),
        json(200, connectionRequestBody(REQUEST_ID.fromSato, 'sato', 'self', 'accepted')),
      );
      const btn = await findConnectButton('承認する');
      const before = api.callsOf(PATH.detail('sato')).length;
      api.on(PATH.detail('sato'), reply);
      fireEvent.click(btn);
      await waitFor(() => expect(text(connectResult())).toBe(`${NAME.sato}さんとつながりました。`));
      // 取り直しを試みて失敗したところまで進める（失敗の前提が成り立っていること）
      await waitFor(() => expect(api.callsOf(PATH.detail('sato')).length).toBe(before + 1));
      await settle();
      expect(api.callsOf(PATH3.accept(REQUEST_ID.fromSato))).toHaveLength(1);
      expect(connectStateText()).toBe(`あなたと${NAME.sato}さんはつながっています。`);
      expectNoRequestActions();
      expect(text(mustConnectSection())).not.toContain(`${NAME.sato}さんから、つながりの申請が届いています。`);
    });

    it(`S3-1: 相互の申請の自動成立（POST /connection-requests が 201 accepted）、その後の GET /peers/<id> が ${label} → 結果の文「…すぐにつながりました。」、欄は「つながっています」で、「つながりを申請する」が無い（S3-1-20）`, async () => {
      const api = await openSato();
      api.on(PATH3.request, json(201, connectionRequestBody(REQUEST_ID.toSato, 'self', 'sato', 'accepted')));
      await openRequestForm();
      const before = api.callsOf(PATH.detail('sato')).length;
      api.on(PATH.detail('sato'), reply);
      fireEvent.click(within(mustConnectSection()).getByRole('button', { name: '申請を送る' }));
      await waitFor(() =>
        expect(text(connectResult())).toBe(`${NAME.sato}さんからも申請が届いていたので、すぐにつながりました。`),
      );
      await waitFor(() => expect(api.callsOf(PATH.detail('sato')).length).toBe(before + 1));
      await settle();
      expect(api.callsOf(PATH3.request)).toHaveLength(1);
      expect(connectStateText()).toBe(`あなたと${NAME.sato}さんはつながっています。`);
      expectNoRequestActions();
    });
  }

  it('S3-2: 取り直しの応答を待っている間も、承認の 200 の直後から「承認する」「辞退する」は無く「つながっています」（取り直しの結果を待たない）（S3-2-22）', async () => {
    const api = await openSato({ pendingRequest: INCOMING });
    api.on(
      PATH3.accept(REQUEST_ID.fromSato),
      json(200, connectionRequestBody(REQUEST_ID.fromSato, 'sato', 'self', 'accepted')),
    );
    const btn = await findConnectButton('承認する');
    const hold = deferred();
    api.on(PATH.detail('sato'), () => hold.promise);
    fireEvent.click(btn);
    await waitFor(() => expect(text(connectResult())).toBe(`${NAME.sato}さんとつながりました。`));
    expect(connectStateText()).toBe(`あなたと${NAME.sato}さんはつながっています。`);
    expectNoRequestActions();
    hold.resolve(json(200, detailWith('sato', { hop: 1, degree: 7 })));
    await settle();
    expect(connectStateText()).toBe(`あなたと${NAME.sato}さんはつながっています。`);
  });

  it('S3-2: 取り直しが API に届かない失敗でも、もう一度「承認する」を押せる箇所が無い（押して 409 REQUEST_NOT_PENDING になる流れに進めない。動作確認 C1 不具合5）（S3-2-22）', async () => {
    const api = await openSato({ pendingRequest: INCOMING });
    api.on(
      PATH3.accept(REQUEST_ID.fromSato),
      json(200, connectionRequestBody(REQUEST_ID.fromSato, 'sato', 'self', 'accepted')),
    );
    const btn = await findConnectButton('承認する');
    api.on(PATH.detail('sato'), () => 'unreachable');
    fireEvent.click(btn);
    await waitFor(() => expect(text(connectResult())).toBe(`${NAME.sato}さんとつながりました。`));
    await settle(100);
    // 詳細のペインのどこにも、この申請への返事のボタンが無い
    expect(within(mustConnectSection()).queryAllByRole('button', { name: /^(承認する|辞退する)$/ })).toHaveLength(0);
    expect(api.callsOf(PATH3.accept(REQUEST_ID.fromSato))).toHaveLength(1);
  });
});

describe('メンバーが自分だけのグループとして申請した時の結果の文（動作確認 C1 不具合4。connections.md §4.3・§5。PG-7-31）', () => {
  const ALONE = { id: GROUP_ID.bousai, name: GROUP_NAME.bousai, memberCount: 1 };

  it('PG-7: 1人のグループからピア（佐藤 花子）へ → 201 stage to → 結果の文が「ピアグループ「防災テックの会」として申請しました。メンバーはあなただけなので、すぐに相手に届きました。佐藤 花子さんの返事を待っています。」（PG-7-31）', async () => {
    const api = installLoggedInWithGroups();
    api.on(PATH.detail('sato'), json(200, detailWith('sato', { groups: [] })));
    api.on(PATH.detail('self'), json(200, detailWith('self', { groups: [ALONE] })));
    api.on(
      PATH3.groupRequest,
      json(201, groupRequest({ from: groupEnd('bousai', 1), to: peerEnd('sato'), requestedBy: 'self', stage: 'to' })),
    );
    await openMain();
    await selectFromList('sato');
    await findDetailName('sato');
    fireEvent.click(await findConnectButton('ピアグループとして申請する'));
    await within(mustConnectSection()).findAllByRole('radio');
    fireEvent.click(within(mustConnectSection()).getByRole('button', { name: 'グループとして申請を送る' }));
    await waitFor(() => expect(api.callsOf(PATH3.groupRequest)).toHaveLength(1));
    expect(api.callsOf(PATH3.groupRequest)[0]!.body).toMatchObject({ fromGroupId: GROUP_ID.bousai, toPeerId: ID.sato });
    await waitFor(() =>
      expect(text(connectResult())).toBe(
        `ピアグループ「${GROUP_NAME.bousai}」として申請しました。メンバーはあなただけなので、すぐに相手に届きました。${NAME.sato}さんの返事を待っています。`,
      ),
    );
    expect(document.activeElement).toBe(connectResult());
    // 「「防災テックの会」を見る」は今までどおり出る
    expect(within(mustConnectSection()).getByRole('button', { name: `「${GROUP_NAME.bousai}」を見る` })).toBeTruthy();
  });

  it('PG-7: 1人のグループからグループ（子どもの居場所づくり・2人）へ → 201 stage to → 結果の文は今までどおり相手のグループの数の形（「賛成 0・反対 0（メンバー 2人）。2人が賛成すると成立します（あと 2人）。2人が反対すると成立しません。」）（PG-7-31）', async () => {
    const api = installLoggedInWithGroups();
    api.on(PATH.detail('self'), json(200, detailWith('self', { groups: [ALONE] })));
    api.on(
      PATH3.groupRequest,
      json(
        201,
        groupRequest({ from: groupEnd('bousai', 1), to: groupEnd('kodomo', 2), requestedBy: 'self', stage: 'to' }),
      ),
    );
    await openMain();
    await selectGroupFromList(GROUP_NAME.kodomo);
    await findDetailHeading(GROUP_NAME.kodomo);
    fireEvent.click(await findConnectButton('ピアグループとして申請する'));
    await within(mustConnectSection()).findAllByRole('radio');
    fireEvent.click(within(mustConnectSection()).getByRole('button', { name: 'グループとして申請を送る' }));
    await waitFor(() => expect(api.callsOf(PATH3.groupRequest)).toHaveLength(1));
    expect(api.callsOf(PATH3.groupRequest)[0]!.body).toMatchObject({
      fromGroupId: GROUP_ID.bousai,
      toGroupId: GROUP_ID.kodomo,
    });
    await waitFor(() =>
      expect(text(connectResult())).toBe(
        `ピアグループ「${GROUP_NAME.bousai}」として申請しました。メンバーはあなただけなので、すぐに相手に届きました。賛成 0・反対 0（メンバー 2人）。2人が賛成すると成立します（あと 2人）。2人が反対すると成立しません。`,
      ),
    );
    expect(api.callsOf(PATH2.group(GROUP_ID.kodomo))).toHaveLength(1);
  });
});
