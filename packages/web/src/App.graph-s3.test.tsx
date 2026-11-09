// 図の Sprint 3 の画面のテスト（接続の線・凡例・一覧の多さの書き方・注目の線と選択中の行の説明・脈打つ動き）。
// 受入条件 PG-7-34（画面の部分）・UR3-1-23（画面の中での始め方・止め方）・UR3-1-24、読み替え S1-3-25・PG-6-22（一覧の行・凡例・段の補足）
// 画面仕様: docs/design/ui/graph.md §8.1（凡例）・§8.2（一覧）・§8.6（注目の線と選択中の行）、graph-style.md §11.3・§11.4
// 動きの確かめは偽の時計（shouldAdvanceTime: waitFor が動くように実時間でも少し進む）。matchMedia は stubMatchMedia（動きを減らさない）か、
// このファイルの reducedMotionMatchMedia（prefers-reduced-motion: reduce に一致）で差し替える
import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react';
import { createElement } from 'react';
import App from './App';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ERR, json, stubMatchMedia } from './test/fake-api';
import {
  GROUP_ID,
  GROUP_NAME,
  ID,
  ME,
  NAME,
  NETWORK_SELF_GROUPS,
  PATH,
  PATH2,
  PATH3,
  REQUEST_ID,
  connectionRequestBody,
  installLoggedInWithGroups,
  noticeId,
  noticeList,
  requestNotice,
} from './test/fixtures';
import { created, latestCy, resetCreated } from './test/cy-registry';
import { findNotice, focusHintText, selectionFullText } from './test/connect-screen';
import {
  findDetailHeading,
  findGroupRow,
  openNotices,
  openPeopleList,
  selectGroupFromList,
} from './test/groups-screen';
import {
  detailPane,
  findDetailName,
  graphPane,
  graphStatus,
  openMain,
  peopleList,
  selectFromList,
  text,
  waitForCenter,
  waitForScreen,
} from './test/screen';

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
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const [GA, GB] = [GROUP_ID.bousai, GROUP_ID.kodomo].sort() as [string, string];

/** 自分が中心の図に、ピアとグループの接続（子どもの居場所づくり ⇔ 自分）とグループどうしの接続を足したもの */
const NETWORK_WITH_CONNECTIONS = {
  ...NETWORK_SELF_GROUPS,
  nodes: NETWORK_SELF_GROUPS.nodes.map((n) => (n.id === ID.self ? { ...n, degree: 3 } : n)),
  groups: NETWORK_SELF_GROUPS.groups.map((g) => ({ ...g, degree: g.id === GROUP_ID.kodomo ? 2 : 1 })),
  groupConnections: [{ group: GROUP_ID.kodomo, peer: ID.self, strength: 0.5 }],
  groupGroupConnections: [{ source: GA, target: GB, strength: 0.25 }],
};

function legendTexts(): string[] {
  const ul = graphPane().querySelector('ul.graph-legend');
  return ul ? [...ul.querySelectorAll('li')].map((li) => text(li)) : [];
}

function installWithConnections() {
  const api = installLoggedInWithGroups();
  api.on(PATH.network('self'), json(200, NETWORK_WITH_CONNECTIONS));
  return api;
}

function reducedMotionMatchMedia() {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: /min-width:\s*1024px/.test(query) ? true : /prefers-reduced-motion:\s*reduce/.test(query),
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    })),
  );
}

/** 指定のミリ秒まで 250ms ずつ時計を進め、その間に is-pulse を持つ線が一度でもあったか */
async function pulseSeenWithin(ms: number): Promise<boolean> {
  let seen = false;
  for (let t = 0; t < ms; t += 250) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });
    if (latestCy().edges('.is-pulse').length > 0) seen = true;
  }
  return seen;
}

/** 250ms ずつ時計を進め、最初に is-pulse が付いた所で止める（最大 ms）。付いたか */
async function advanceUntilPulse(ms: number): Promise<boolean> {
  for (let t = 0; t < ms; t += 250) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });
    if (latestCy().edges('.is-pulse').length > 0) return true;
  }
  return false;
}

/** is-pulse を持つ線の id の一覧 */
function pulsingIds(): string[] {
  return latestCy()
    .edges('.is-pulse')
    .map((e) => e.id())
    .sort();
}

function focusEdgeIds(): string[] {
  return latestCy()
    .edges('.is-focus-edge')
    .map((e) => e.id())
    .sort();
}

function edgesTouching(id: string): string[] {
  return latestCy()
    .edges()
    .filter((e) => e.data('source') === id || e.data('target') === id)
    .map((e) => e.id())
    .sort();
}

describe('接続の線・凡例・一覧（graph.md §8.1・§8.2。PG-7-34）', () => {
  it('PG-7: network の groupConnections・groupGroupConnections の数だけ、接続の線（isGroupConnection・isGroupGroupConnection）が Cytoscape.js に入る（PG-7-34）', async () => {
    installWithConnections();
    await openMain();
    await waitFor(() => expect(latestCy().edges('[?isGroupConnection]')).toHaveLength(1));
    expect(latestCy().edges('[?isGroupGroupConnection]')).toHaveLength(1);
    expect(latestCy().edges('[?isMembership]')).toHaveLength(NETWORK_SELF_GROUPS.memberships.length);
  });

  it('PG-7: 凡例の大きさの項目は「円・四角の大きさ: つながりの多さ」、接続の線がある時は最後に「四角への実線: 接続」（PG-7-34）', async () => {
    installWithConnections();
    await openMain();
    await waitFor(() => expect(legendTexts()).toContain('四角への実線: 接続'));
    expect(legendTexts().at(-1)).toBe('四角への実線: 接続');
    expect(legendTexts()).toContain('円・四角の大きさ: つながりの多さ');
    expect(legendTexts().join(' ')).not.toContain('直接のつながりの多さ');
  });

  it('PG-7: 接続の線が無い図では「四角への実線: 接続」が無く、大きさの項目は「円・四角の大きさ: つながりの多さ」（凡例の読み替え）（PG-7-34）', async () => {
    installLoggedInWithGroups();
    await openMain();
    await waitFor(() => expect(legendTexts()).toContain('円・四角の大きさ: つながりの多さ'));
    expect(legendTexts()).not.toContain('四角への実線: 接続');
  });

  it('PG-7: 一覧の人の行は「つながり 3」（「人」を付けない）、グループの行はいつも「ピアグループ・メンバー 2人・接続 N」（0 も）（S1-3-25・PG-6-22 の読み替え）（PG-7-34）', async () => {
    installLoggedInWithGroups();
    await openMain();
    const row = await findGroupRow(GROUP_NAME.bousai);
    expect(text(row)).toBe(`${GROUP_NAME.bousai} ピアグループ・メンバー 2人・接続 0`);
    const person = within(peopleList()).getByRole('button', { name: new RegExp(`^${NAME.suzuki}`), hidden: true });
    expect(text(person)).toContain('つながり 3');
    expect(text(person)).not.toContain('つながり 3人');
  });

  it('PG-7: 接続のある図では、グループの行が「・接続 1」「・接続 2」になり、段の補足が「輪には数えません。四角の大きさは接続の数です（円とは大きさの決め方が違います）。メンバーと点線で、接続した相手と実線で結んでいます。」（PG-7-34）', async () => {
    installWithConnections();
    await openMain();
    expect(text(await findGroupRow(GROUP_NAME.bousai))).toContain('・接続 1');
    expect(text(await findGroupRow(GROUP_NAME.kodomo))).toContain('・接続 2');
    openPeopleList();
    expect(text(peopleList())).toContain(
      '輪には数えません。四角の大きさは接続の数です（円とは大きさの決め方が違います）。メンバーと点線で、接続した相手と実線で結んでいます。',
    );
  });

  it('PG-7: 接続の無い図の段の補足は「輪には数えません。四角の大きさは接続の数です（円とは大きさの決め方が違います）。メンバーと点線で結んでいます。」（PG-6-22 の読み替え）（PG-7-34）', async () => {
    installLoggedInWithGroups();
    await openMain();
    openPeopleList();
    await waitFor(() =>
      expect(text(peopleList())).toContain(
        '輪には数えません。四角の大きさは接続の数です（円とは大きさの決め方が違います）。メンバーと点線で結んでいます。',
      ),
    );
  });
});

describe('注目の線と選択中の行の説明（graph.md §8.6。UR3-1-24）', () => {
  it('UR3-1: 図が成功して何も選んでいない時、中心（自分）に着く線が注目で、選択中の行は「濃い線は、あなたのつながりです」（UR3-1-24）', async () => {
    installWithConnections();
    await openMain();
    await waitFor(() => expect(selectionFullText()).toBe('濃い線は、あなたのつながりです'));
    expect(focusHintText()).toBe('濃い線は、あなたのつながりです');
    await waitFor(() => expect(focusEdgeIds()).toEqual(edgesTouching(ID.self)));
  });

  it('UR3-1: 図の人を選ぶ → 注目がその人に替わり、行は「鈴木 一郎さんを選んでいます。濃い線がそのつながりです」。図は作り直さない（network を呼ばない）（UR3-1-24）', async () => {
    const api = installWithConnections();
    await openMain();
    const net = api.callsOf(PATH.network('self')).length;
    const cyCount = created.length;
    await selectFromList('suzuki');
    await findDetailName('suzuki');
    await waitFor(() => expect(selectionFullText()).toBe(`${NAME.suzuki}さんを選んでいます。濃い線がそのつながりです`));
    await waitFor(() => expect(focusEdgeIds()).toEqual(edgesTouching(ID.suzuki)));
    expect(api.callsOf(PATH.network('self'))).toHaveLength(net);
    expect(created.length).toBe(cyCount);
  });

  it('UR3-1: グループを選ぶ →「ピアグループ「防災テックの会」を選んでいます。接続 1。濃い線がそのつながりです」（N は groups[].degree）（UR3-1-24）', async () => {
    installWithConnections();
    await openMain();
    await selectGroupFromList(GROUP_NAME.bousai);
    await findDetailHeading(GROUP_NAME.bousai);
    await waitFor(() =>
      expect(selectionFullText()).toBe(
        `ピアグループ「${GROUP_NAME.bousai}」を選んでいます。接続 1。濃い線がそのつながりです`,
      ),
    );
    await waitFor(() => expect(focusEdgeIds()).toEqual(edgesTouching(GROUP_ID.bousai)));
  });

  for (const via of ['一覧', '図'] as const) {
    it(`UR3-1: 佐藤 花子を選んだ後に、${via}で中心の人（自分）を選ぶ → 注目が中心の線に戻り（何も選んでいない時と同じ線）、行は「あなた（山田 太郎）を選んでいます。濃い線がそのつながりです」。図は作り直さない（テスト設計レビュー C1 要修正6: 選びを外す操作は足さない）（UR3-1-24）`, async () => {
      const api = installWithConnections();
      await openMain();
      // 図の要素が入る前は focusEdgeIds と edgesTouching がどちらも空で一致してしまうので、先に注目の線が付くのを待つ
      await waitFor(() => expect(focusEdgeIds().length).toBeGreaterThan(0));
      await waitFor(() => expect(focusEdgeIds()).toEqual(edgesTouching(ID.self)));
      const firstFocus = focusEdgeIds();
      const net = api.callsOf(PATH.network('self')).length;
      const cyCount = created.length;
      await selectFromList('sato');
      await findDetailName('sato');
      await waitFor(() => expect(focusEdgeIds()).toEqual(edgesTouching(ID.sato)));
      if (via === '一覧') {
        await selectFromList('self');
      } else {
        act(() => {
          latestCy().$id(ID.self).emit('tap');
        });
      }
      await findDetailName('self');
      await waitFor(() =>
        expect(selectionFullText()).toBe(`あなた（${NAME.self}）を選んでいます。濃い線がそのつながりです`),
      );
      await waitFor(() => expect(focusEdgeIds()).toEqual(firstFocus));
      const rest = latestCy()
        .edges()
        .map((e) => e.id())
        .filter((id) => !firstFocus.includes(id))
        .sort();
      expect(
        latestCy()
          .edges('.is-dim-edge')
          .map((e) => e.id())
          .sort(),
      ).toEqual(rest);
      expect(api.callsOf(PATH.network('self'))).toHaveLength(net);
      expect(created.length).toBe(cyCount);
    });
  }

  it('UR3-1: 多さ 0 のグループを選んでも「接続 0。」を出す（UR3-1-24）', async () => {
    installLoggedInWithGroups();
    await openMain();
    await selectGroupFromList(GROUP_NAME.bousai);
    await findDetailHeading(GROUP_NAME.bousai);
    await waitFor(() =>
      expect(selectionFullText()).toBe(
        `ピアグループ「${GROUP_NAME.bousai}」を選んでいます。接続 0。濃い線がそのつながりです`,
      ),
    );
  });

  it('UR3-1: 図にいない人を選んだ時（お知らせの「詳細を見る」から木村 五郎）は今の文だけで、注目の説明を足さない。注目は中心のまま（UR3-1-24）', async () => {
    const api = installWithConnections();
    api.on(
      PATH2.notifications,
      json(
        200,
        noticeList([
          requestNotice(
            1,
            'connection_request',
            'kimura',
            { id: REQUEST_ID.fromKimura, status: 'pending', message: '' },
            false,
          ),
        ]),
      ),
    );
    await openMain();
    await openNotices();
    fireEvent.click(
      within(await findNotice(noticeId(1))).getByRole('button', { name: `${NAME.kimura}さんの詳細を見る` }),
    );
    await findDetailName('kimura');
    await waitFor(() => expect(selectionFullText()).toContain('今の図には入っていません'));
    expect(focusHintText()).toBe('');
    expect(selectionFullText()).not.toContain('濃い線');
    expect(focusEdgeIds()).toEqual(edgesTouching(ID.self));
  });

  it('UR3-1: 読み込み中・エラーの時は説明の文が無い（UR3-1-24）', async () => {
    const api = installWithConnections();
    api.on(PATH.network('self'), () => ERR.dbUnavailable());
    render(createElement(App));
    await waitForScreen('main');
    await waitFor(() => expect(text(graphStatus())).toContain('データベースに接続できません'));
    expect(focusHintText()).toBe('');
    expect(selectionFullText()).not.toContain('濃い線');
  });

  it('UR3-1: 静かな取り直し（お知らせで承認した後）の間は、前に出ていた説明の文が替わらない（UR3-1-24）', async () => {
    const api = installWithConnections();
    api.on(
      PATH2.notifications,
      json(
        200,
        noticeList([
          requestNotice(
            1,
            'connection_request',
            'sato',
            { id: REQUEST_ID.fromSato, status: 'pending', message: '' },
            false,
          ),
        ]),
      ),
    );
    api.on(
      PATH3.accept(REQUEST_ID.fromSato),
      json(200, connectionRequestBody(REQUEST_ID.fromSato, 'sato', 'self', 'accepted')),
    );
    api.on(PATH.me, json(200, { ...ME, unreadNotificationCount: 0 }));
    await openMain();
    await waitFor(() => expect(focusHintText()).toBe('濃い線は、あなたのつながりです'));
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    api.on(PATH.network('self'), async () => {
      await gate;
      return json(200, NETWORK_WITH_CONNECTIONS);
    });
    await openNotices();
    fireEvent.click(within(await findNotice(noticeId(1))).getByRole('button', { name: '承認する' }));
    await waitFor(() => expect(api.callsOf(PATH.network('self')).length).toBeGreaterThanOrEqual(2));
    expect(focusHintText()).toBe('濃い線は、あなたのつながりです');
    await act(async () => {
      release();
    });
    await waitFor(() => expect(focusHintText()).toBe('濃い線は、あなたのつながりです'));
  });

  it('UR3-1: PC の選択中の行には title で全文が入る（見た目は2行までで、超える時は2行目の終わりが「…」。graph.md §9.4。UR3-1-30 (4) を T4-3-20 で読み替え）（UR3-1-24）', async () => {
    installWithConnections();
    await openMain();
    await selectGroupFromList(GROUP_NAME.bousai);
    await findDetailHeading(GROUP_NAME.bousai);
    await waitFor(() => expect(selectionFullText()).toContain('濃い線がそのつながりです'));
    const line = graphPane().querySelector('.graph-selection')!;
    expect(line.getAttribute('title')).toBe(selectionFullText());
  });
});

describe('脈打つ動きの始め方・止め方（graph-style.md §11.3・§11.4。UR3-1-23 の画面の部分）', () => {
  it('UR3-1: 最初の表示（注目が中心に決まった時）で、動きを減らさない時は注目の線に is-pulse が付く（4.5秒の間）（UR3-1-23）', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    installWithConnections();
    await openMain();
    await waitFor(() => expect(focusEdgeIds().length).toBeGreaterThan(0));
    expect(await pulseSeenWithin(4_500)).toBe(true);
    // 4.5秒の後は付かない
    expect(await pulseSeenWithin(3_000)).toBe(false);
  });

  it('UR3-1: 動きを減らす設定（matchMedia の prefers-reduced-motion: reduce が一致）では is-pulse が一度も付かず、注目の線の transition-duration が 0（UR3-1-23・UR3-1-22）', async () => {
    reducedMotionMatchMedia();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    installWithConnections();
    await openMain();
    await waitFor(() => expect(focusEdgeIds().length).toBeGreaterThan(0));
    expect(await pulseSeenWithin(5_000)).toBe(false);
    const e = latestCy().edges('.is-focus-edge')[0]!;
    expect(Number.parseFloat(String(e.style('transition-duration')))).toBe(0);
  });

  it('UR3-1: 注目が変わると（人を選ぶ）、新しい注目の線で脈打ちを始め直す（UR3-1-23）', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    installWithConnections();
    await openMain();
    await pulseSeenWithin(5_000);
    await selectFromList('suzuki');
    await findDetailName('suzuki');
    await waitFor(() => expect(focusEdgeIds()).toEqual(edgesTouching(ID.suzuki)));
    let pulsedOnSuzuki = false;
    for (let t = 0; t < 4_500; t += 250) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(250);
      });
      const pulsing = latestCy()
        .edges('.is-pulse')
        .map((x) => x.id())
        .sort();
      if (pulsing.length > 0) {
        expect(pulsing).toEqual(edgesTouching(ID.suzuki));
        pulsedOnSuzuki = true;
      }
    }
    expect(pulsedOnSuzuki).toBe(true);
  });

  it('UR3-1: 脈打つ途中（1回目の山の間）で注目が変わると、前の注目の線の動きは止まり、新しい注目の線だけで3回脈打ち直して止まる（テスト設計レビュー C1 指摘2）（UR3-1-23）', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    installWithConnections();
    await openMain();
    await waitFor(() => expect(focusEdgeIds()).toEqual(edgesTouching(ID.self)));
    // 1回目の山（0.75〜1.5秒）に入った所で選ぶ。前の動きはまだ 3秒以上残っている
    expect(await advanceUntilPulse(2_000)).toBe(true);
    await selectFromList('suzuki');
    await findDetailName('suzuki');
    await waitFor(() => expect(focusEdgeIds()).toEqual(edgesTouching(ID.suzuki)));
    const suzukiEdges = edgesTouching(ID.suzuki);
    // 前の注目（自分）の線のうち、鈴木 一郎に着かないもの。前の動きが残るとここに is-pulse が付く
    const selfOnly = edgesTouching(ID.self).filter((id) => !suzukiEdges.includes(id));
    expect(selfOnly.length).toBeGreaterThan(0);
    let rises = 0;
    // 選んだ時に既に新しい山に入っていても1回と数える（前の山は applyFocus で外れているので、前の動きの山を数えることは無い）
    let wasOn = false;
    for (let t = 0; t < 6_000; t += 250) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(250);
      });
      const pulsing = pulsingIds();
      for (const id of selfOnly) expect(pulsing, `前の注目の線 ${id} に is-pulse が付いた`).not.toContain(id);
      if (pulsing.length > 0) expect(pulsing).toEqual(suzukiEdges);
      const on = pulsing.length > 0;
      if (on && !wasOn) rises += 1;
      wasOn = on;
    }
    // 新しい注目で始め直した3回だけ（前の動きの残りと重なると、山の数や形が崩れる）
    expect(rises).toBe(3);
    // 6秒の後はどこにも付かない
    expect(await pulseSeenWithin(3_000)).toBe(false);
  });

  it('UR3-1: 佐藤 花子を選んだ後に一覧で自分（中心）を選び直すと、注目が中心に戻ったので自分に着く線でもう一度脈打つ（graph-style.md §11.3。テスト設計レビュー C1 要修正6）（UR3-1-23）', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    installWithConnections();
    await openMain();
    await pulseSeenWithin(5_000);
    await selectFromList('sato');
    await findDetailName('sato');
    await waitFor(() => expect(focusEdgeIds()).toEqual(edgesTouching(ID.sato)));
    await pulseSeenWithin(5_000);
    await selectFromList('self');
    await findDetailName('self');
    await waitFor(() => expect(focusEdgeIds()).toEqual(edgesTouching(ID.self)));
    let pulsedOnSelf = false;
    for (let t = 0; t < 4_500; t += 250) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(250);
      });
      const pulsing = pulsingIds();
      if (pulsing.length > 0) {
        expect(pulsing).toEqual(edgesTouching(ID.self));
        pulsedOnSelf = true;
      }
    }
    expect(pulsedOnSelf).toBe(true);
  });

  // Sprint 4 で読み替え（sprint-4.md の読み替えの表 UR3-1-23。FB3-1-20・graph-style.md §15.1）: 自分の操作による取り直しで
  // 注目の線の組が増えた時は脈打つ。ここは注目が自分のまま自分と佐藤 花子の線が増えるので、付かない → 付く に替えた
  it('UR3-1: 同じ注目の点のまま図を静かに取り直して（お知らせで承認した後）注目の線の組が増えた時は is-pulse が付く。新しい線にも is-focus-edge は付く（UR3-1-23 を FB3-1-20 で読み替え）', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const api = installWithConnections();
    api.on(
      PATH2.notifications,
      json(
        200,
        noticeList([
          requestNotice(
            1,
            'connection_request',
            'sato',
            { id: REQUEST_ID.fromSato, status: 'pending', message: '' },
            false,
          ),
        ]),
      ),
    );
    api.on(
      PATH3.accept(REQUEST_ID.fromSato),
      json(200, connectionRequestBody(REQUEST_ID.fromSato, 'sato', 'self', 'accepted')),
    );
    await openMain();
    await pulseSeenWithin(5_000);
    const [a, b] = [ID.self, ID.sato].sort();
    api.on(
      PATH.network('self'),
      json(200, {
        ...NETWORK_WITH_CONNECTIONS,
        nodes: NETWORK_WITH_CONNECTIONS.nodes.map((n) => (n.id === ID.sato ? { ...n, hop: 1 } : n)),
        edges: [...NETWORK_WITH_CONNECTIONS.edges, { source: a!, target: b!, strength: 0.5 }],
      }),
    );
    await openNotices();
    fireEvent.click(within(await findNotice(noticeId(1))).getByRole('button', { name: '承認する' }));
    await waitFor(() => expect(latestCy().getElementById(`${a}__${b}`).length).toBe(1));
    await waitFor(() => expect(latestCy().getElementById(`${a}__${b}`).hasClass('is-focus-edge')).toBe(true));
    expect(await pulseSeenWithin(5_000)).toBe(true);
  });

  it('UR3-1: 中心の切り替えがエラーになった後に「自分を中心に戻す」で同じ点が注目に戻った時は「変わった」とみなして脈打ちを始める（デザインレビュー C1 指摘6）（UR3-1-23）', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const api = installWithConnections();
    api.on(PATH.network('suzuki'), () => ERR.dbUnavailable());
    await openMain();
    await pulseSeenWithin(5_000);
    await selectFromList('suzuki');
    await findDetailName('suzuki');
    fireEvent.click(await within(detailPane()).findByRole('button', { name: 'この人のつながりを見る' }));
    await waitFor(() => expect(text(graphStatus())).toContain('データベースに接続できません'));
    fireEvent.click(within(graphPane()).getByRole('button', { name: '自分を中心に戻す' }));
    await waitForCenter('self');
    await waitFor(() => expect(focusEdgeIds().length).toBeGreaterThan(0));
    expect(await pulseSeenWithin(4_500)).toBe(true);
  });

  it('UR3-1: 図の部品を外す（ログアウト）と動きが止まり、その後に時計を進めても例外にならない（UR3-1-23）', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    installWithConnections();
    await openMain();
    await waitFor(() => expect(focusEdgeIds().length).toBeGreaterThan(0));
    // 脈打つ途中（1回目の山）でログアウトする
    expect(await advanceUntilPulse(2_000)).toBe(true);
    const cy = latestCy();
    const errors: unknown[] = [];
    const onError = (e: ErrorEvent) => errors.push(e.error);
    window.addEventListener('error', onError);
    fireEvent.click(
      within(document.querySelector('header') as HTMLElement).getByRole('button', { name: 'ログアウト' }),
    );
    await waitFor(() => expect(document.querySelector('[data-screen]')?.getAttribute('data-screen')).toBe('login'));
    await act(async () => {});
    // 部品を外した後は、脈打ちの時計が残っていても見つけられるよう、線のクラスの付け外しを見張る
    // （Cytoscape.js が壊された後はクラスの付け外しが例外にならないことがあるため。テスト設計レビュー C1 提案8）
    const proto = Object.getPrototypeOf(cy.edges()) as Record<string, (...args: unknown[]) => unknown>;
    const pulseCalls: string[] = [];
    for (const name of ['addClass', 'removeClass', 'toggleClass', 'classes']) {
      const original = proto[name]!;
      vi.spyOn(proto, name).mockImplementation(function (this: unknown, ...args: unknown[]) {
        if (JSON.stringify(args).includes('is-pulse')) pulseCalls.push(name);
        return original.apply(this, args);
      });
    }
    await act(async () => {
      await vi.advanceTimersByTimeAsync(6_000);
    });
    window.removeEventListener('error', onError);
    expect(errors).toEqual([]);
    expect(pulseCalls, 'ログアウトの後も is-pulse を付け外ししている（脈打ちの時計が止まっていない）').toEqual([]);
    if (!cy.destroyed()) expect(cy.edges('.is-pulse').length).toBe(0);
  });
});
