// グラフ画面のテスト。受入条件 S1-2-24〜S1-2-27、S1-4-10〜S1-4-14、T1-5-02 (3)、T1-5-07 (3)
// 画面仕様: docs/design/ui/graph.md、detail-pane.md §4、graph-style.md §9。Cytoscape.js は描画なしのものに差し替える
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { ERR, UNREACHABLE_MESSAGE, deferred, json, stubMatchMedia } from './test/fake-api';
import {
  ID,
  NAME,
  NETWORK_SATO,
  NETWORK_SELF,
  NETWORK_SELF_EMPTY,
  PATH,
  installLoggedIn,
  installLoggedOut,
} from './test/fixtures';
import { created, latestCy, personNodes, resetCreated, selectedIds } from './test/cy-registry';
import {
  LOGIN_TITLE,
  centerTitle,
  detailPane,
  findDetailName,
  graphPane,
  graphStatus,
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
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const VIEW_NETWORK = 'この人のつながりを見る';
const BACK_TO_SELF = '自分を中心に戻す';

/** 指標のまとめ（graph.md §2.2）を [項目, 値] の組で読む */
function summaryPairs(): [string, string][] {
  const dl = graphPane().querySelector('dl.graph-summary');
  if (!dl) return [];
  return [...dl.querySelectorAll('dt')].map((dt) => [text(dt), text(dt.nextElementSibling)]);
}

function summaryTitle(): string {
  return text(graphPane().querySelector('.graph-summary__title'));
}

async function openMain() {
  render(<App />);
  await waitForScreen('main');
  await waitForCenter('self');
}

/** 詳細を開いてから「この人のつながりを見る」で中心を変える */
async function centerOn(who: 'sato' | 'kimura') {
  await selectFromList(who);
  await findDetailName(who);
  fireEvent.click(await within(detailPane()).findByRole('button', { name: VIEW_NETWORK }));
  await waitForCenter(who);
}

describe('グラフの取得（S1-2-24）', () => {
  it('S1-2: 開いた時（GET /me が 200）に GET /peers/<自分の id>/network?depth=3 を呼ぶ（S1-2-24）', async () => {
    const api = installLoggedIn();
    await openMain();
    await waitFor(() => expect(api.callsOf(PATH.network('self'))).toHaveLength(1));
  });

  it('S1-2: ログインした後、ログインした人の network?depth=3 を呼ぶ（S1-2-24）', async () => {
    const api = installLoggedOut();
    render(<App />);
    await screen.findByRole('heading', { level: 2, name: LOGIN_TITLE });
    const card = screen.getByRole('heading', { level: 2, name: LOGIN_TITLE }).closest('section') as HTMLElement;
    fireEvent.click(await within(card).findByRole('button', { name: new RegExp(`^${NAME.sato}`) }));
    await waitFor(() => expect(api.callsOf(PATH.network('sato'))).toHaveLength(1));
  });

  it('S1-2: Cytoscape.js は createCy を通して作り、図の人のノードは network の nodes と同じ（S1-2-24・graph-style.md §9）', async () => {
    installLoggedIn();
    await openMain();
    await waitFor(() => expect(created.length).toBeGreaterThan(0));
    await waitFor(() =>
      expect(
        personNodes(latestCy())
          .map((n) => n.id())
          .sort(),
      ).toEqual(NETWORK_SELF.nodes.map((n) => n.id).sort()),
    );
  });
});

describe('グラフのエラー（S1-2-25）', () => {
  for (const [label, reply, message, state] of [
    ['503 DB_UNAVAILABLE', () => ERR.dbUnavailable(), 'データベースに接続できません', 'db-error'],
    ['API_UNREACHABLE', () => 'unreachable' as const, UNREACHABLE_MESSAGE, 'api-error'],
  ] as const) {
    it(`S1-2: network が ${label} なら、グラフの場所に message を出し、「つながりを読み込み中…」のまま止まらない（S1-2-25）`, async () => {
      const api = installLoggedIn();
      api.on(PATH.network('self'), reply);
      render(<App />);
      await waitForScreen('main');
      await waitFor(() => expect(text(graphStatus())).toContain(message));
      expect(graphStatus().getAttribute('data-state')).toBe(state);
      expect(text(graphStatus())).not.toContain('つながりを読み込み中…');
      // 状態表示と再試行のボタンは role="img" のキャンバスの中に置かない（graph.md §2.3・§7）
      const canvas = within(graphPane()).getByRole('img');
      expect(within(canvas).queryByText(message)).toBeNull();
      expect(within(canvas).queryByRole('button')).toBeNull();
    });
  }

  for (const [label, reply, message] of [
    ['404 PEER_NOT_FOUND', () => ERR.peerNotFound(), '指定された人が見つかりません'],
    ['503 DB_UNAVAILABLE', () => ERR.dbUnavailable(), 'データベースに接続できません'],
    ['API_UNREACHABLE', () => 'unreachable' as const, UNREACHABLE_MESSAGE],
  ] as const) {
    it(`S1-2: 中心を自分以外にした時の network が ${label} なら message を出し、「自分を中心に戻す」で自分の図に戻れる（S1-2-25）`, async () => {
      const api = installLoggedIn();
      api.on(PATH.network('sato'), reply);
      await openMain();
      await selectFromList('sato');
      await findDetailName('sato');
      fireEvent.click(await within(detailPane()).findByRole('button', { name: VIEW_NETWORK }));
      await waitFor(() => expect(text(graphStatus())).toContain(message));
      const back = within(graphPane()).getByRole('button', { name: BACK_TO_SELF });
      fireEvent.click(back);
      await waitForCenter('self');
      await waitFor(() => expect(api.callsOf(PATH.network('self'))).toHaveLength(2));
      await waitFor(() => expect(text(graphStatus())).toBe(''));
    });
  }

  it('S1-2: 中心が自分以外の 404 では補足「この人は見つかりませんでした。「自分を中心に戻す」を押してください」で、「もう一度読み込む」は出さない（graph.md §3）（S1-2-25）', async () => {
    const api = installLoggedIn();
    api.on(PATH.network('sato'), () => ERR.peerNotFound());
    await openMain();
    await centerOn('sato').catch(() => undefined);
    await waitFor(() =>
      expect(text(graphStatus())).toContain('この人は見つかりませんでした。「自分を中心に戻す」を押してください'),
    );
    expect(within(graphPane()).queryByRole('button', { name: 'もう一度読み込む' })).toBeNull();
  });
});

describe('指標のまとめ（S1-2-26）', () => {
  it('S1-2: 中心が自分なら「あなたから見た人数」と 1次 2人・2次 1人・3次 1人・合計 4人 を文字で示す（S1-2-26）', async () => {
    installLoggedIn();
    await openMain();
    await waitFor(() =>
      expect(summaryPairs()).toEqual([
        ['1次', '2人'],
        ['2次', '1人'],
        ['3次', '1人'],
        ['合計', '4人'],
      ]),
    );
    expect(summaryTitle()).toBe('あなたから見た人数');
  });

  it('S1-2: 中心が自分以外なら「佐藤 花子さんから見た人数」と中心からの hop で数えた人数（0人も出す）（S1-2-26）', async () => {
    installLoggedIn();
    await openMain();
    await centerOn('sato');
    await waitFor(() => expect(summaryTitle()).toBe(`${NAME.sato}さんから見た人数`));
    await waitFor(() =>
      expect(summaryPairs()).toEqual([
        ['1次', '3人'],
        ['2次', '2人'],
        ['3次', '0人'],
        ['合計', '5人'],
      ]),
    );
  });
});

describe('つながりが0本の人（S1-2-27）', () => {
  it('S1-2: nodes が中心1人・edges が空なら、中心のノードを描き、「あなたには、まだつながりがありません」を出す（エラーにしない）（S1-2-27）', async () => {
    const api = installLoggedIn();
    api.on(PATH.network('self'), json(200, NETWORK_SELF_EMPTY));
    await openMain();
    expect(await within(graphPane()).findByText('あなたには、まだつながりがありません')).toBeTruthy();
    expect(text(graphStatus())).toBe('');
    expect(graphStatus().getAttribute('data-state')).not.toMatch(/error/);
    await waitFor(() => expect(personNodes(latestCy()).map((n) => n.id())).toEqual([ID.self]));
    await waitFor(() =>
      expect(summaryPairs()).toEqual([
        ['1次', '0人'],
        ['2次', '0人'],
        ['3次', '0人'],
        ['合計', '0人'],
      ]),
    );
  });
});

describe('この人のつながりを見る・自分を中心に戻す（S1-4-10・S1-4-11）', () => {
  it('S1-4: 自分以外の詳細で「この人のつながりを見る」→ network?depth=3 を呼び、中心がその人に変わり、誰が中心かが文字で分かる（S1-4-10）', async () => {
    const api = installLoggedIn();
    await openMain();
    await centerOn('sato');
    expect(api.callsOf(PATH.network('sato'))).toHaveLength(1);
    expect(text(document.getElementById('graph-center-title'))).toBe(centerTitle('sato'));
    await waitFor(() =>
      expect(
        personNodes(latestCy())
          .map((n) => n.id())
          .sort(),
      ).toEqual(NETWORK_SATO.nodes.map((n) => n.id).sort()),
    );
  });

  it('S1-4: 中心が自分の時は「自分を中心に戻す」を出さない。自分以外なら出て、押すと自分の network?depth=3 を呼び中心が戻る（S1-4-11）', async () => {
    const api = installLoggedIn();
    await openMain();
    expect(within(graphPane()).queryByRole('button', { name: BACK_TO_SELF })).toBeNull();
    await centerOn('sato');
    fireEvent.click(within(graphPane()).getByRole('button', { name: BACK_TO_SELF }));
    await waitForCenter('self');
    await waitFor(() => expect(api.callsOf(PATH.network('self'))).toHaveLength(2));
    expect(within(graphPane()).queryByRole('button', { name: BACK_TO_SELF })).toBeNull();
  });

  it('S1-4: 中心を変えた直後に自分に戻し、先に要求した中心の応答が後から届いても、表示は自分の図のまま（S1-4-11）', async () => {
    const api = installLoggedIn();
    const late = deferred();
    api.on(PATH.network('sato'), () => late.promise);
    await openMain();
    await selectFromList('sato');
    await findDetailName('sato');
    fireEvent.click(await within(detailPane()).findByRole('button', { name: VIEW_NETWORK }));
    await waitForCenter('sato');
    fireEvent.click(within(graphPane()).getByRole('button', { name: BACK_TO_SELF }));
    await waitForCenter('self');
    await waitFor(() => expect(summaryTitle()).toBe('あなたから見た人数'));
    await act(async () => {
      late.resolve(json(200, NETWORK_SATO));
      await late.promise;
    });
    await new Promise((r) => setTimeout(r, 30));
    expect(text(document.getElementById('graph-center-title'))).toBe(centerTitle('self'));
    expect(summaryTitle()).toBe('あなたから見た人数');
    expect(
      personNodes(latestCy())
        .map((n) => n.id())
        .sort(),
    ).toEqual(NETWORK_SELF.nodes.map((n) => n.id).sort());
  });
});

describe('自分と中心の見分け（S1-4-12）', () => {
  it('S1-4: 中心が自分以外で自分が図にいる時、自分のノードは isSelf、中心のノードは isCenter を持つ（S1-4-12）', async () => {
    installLoggedIn();
    await openMain();
    await centerOn('sato');
    await waitFor(() => expect(latestCy().$id(ID.sato).data('isCenter')).toBe(true));
    const cy = latestCy();
    expect(cy.$id(ID.self).data('isSelf')).toBe(true);
    expect(cy.$id(ID.self).data('isCenter')).toBe(false);
    expect(cy.$id(ID.sato).data('isSelf')).toBe(false);
  });

  it('S1-4: 自分が図にいない時もエラーにならず、凡例に「あなたはこの図に入っていません」を出す（S1-4-12）', async () => {
    installLoggedIn();
    await openMain();
    await centerOn('sato');
    await centerOn('kimura');
    expect(await within(graphPane()).findByText('あなたはこの図に入っていません')).toBeTruthy();
    expect(text(graphStatus())).toBe('');
    await waitFor(() => expect(personNodes(latestCy()).some((n) => n.data('isSelf') === true)).toBe(false));
  });
});

describe('中心が自分以外の時の詳細（S1-4-13・S1-4-14）', () => {
  it('S1-4: 中心が自分以外の時に人を選ぶと、詳細の「何次か」は自分基準（relationToMe）の値（リングの位置ではない）（S1-4-13）', async () => {
    installLoggedIn();
    await openMain();
    await centerOn('sato');
    // 高橋 四郎は 佐藤 花子 から1次（リング1周目）だが、自分からは3次
    await selectFromList('takahashi');
    await findDetailName('takahashi');
    expect(await within(detailPane()).findByText('あなたから3次')).toBeTruthy();
    expect(within(detailPane()).queryByText('あなたから1次')).toBeNull();
  });

  it('S1-4: 詳細の人が今の中心と同じなら「この人のつながりを見る」を出さない（S1-4-14）', async () => {
    installLoggedIn();
    await openMain();
    await centerOn('sato');
    await findDetailName('sato');
    expect(within(detailPane()).queryByRole('button', { name: VIEW_NETWORK })).toBeNull();
  });

  it('S1-4: 自分の詳細で中心が自分なら出さず、中心が自分以外なら「自分のつながりを見る」を出す（detail-pane.md §4）（S1-4-14）', async () => {
    installLoggedIn();
    await openMain();
    await selectFromList('self');
    await findDetailName('self');
    expect(within(detailPane()).queryByRole('button', { name: VIEW_NETWORK })).toBeNull();
    expect(within(detailPane()).queryByRole('button', { name: '自分のつながりを見る' })).toBeNull();

    await centerOn('sato');
    await selectFromList('self');
    await findDetailName('self');
    const back = await within(detailPane()).findByRole('button', { name: '自分のつながりを見る' });
    fireEvent.click(back);
    await waitForCenter('self');
  });

  it('S1-4: 中心を変えても詳細は残す（graph.md §4.1）（S1-4-14）', async () => {
    installLoggedIn();
    await openMain();
    await selectFromList('suzuki');
    await findDetailName('suzuki');
    await selectFromList('sato');
    await findDetailName('sato');
    fireEvent.click(await within(detailPane()).findByRole('button', { name: VIEW_NETWORK }));
    await waitForCenter('sato');
    fireEvent.click(within(graphPane()).getByRole('button', { name: BACK_TO_SELF }));
    await waitForCenter('self');
    expect(await findDetailName('sato')).toBeTruthy();
  });

  it('S1-4: 選んでいた人が新しい図にいなくてもエラーにならず、「今の図には入っていません」を出す（S1-4-14）', async () => {
    installLoggedIn();
    await openMain();
    await centerOn('sato');
    await selectFromList('kimura');
    await findDetailName('kimura');
    fireEvent.click(within(graphPane()).getByRole('button', { name: BACK_TO_SELF }));
    await waitForCenter('self');
    expect(
      await within(graphPane()).findByText(`${NAME.kimura}さんは今の図には入っていません（詳細は右に出ています）`),
    ).toBeTruthy();
    expect(text(graphStatus())).toBe('');
    expect(await findDetailName('kimura')).toBeTruthy();
    await waitFor(() => expect(selectedIds(latestCy())).toEqual([]));
  });

  it('S1-4: スマホ幅（min-width: 1024px に当たらない）では「今の図には入っていません（詳細は下に出ています）」を出す（graph.md §2.4・§8。S1-4-14 の補足）', async () => {
    stubMatchMedia(false);
    installLoggedIn();
    await openMain();
    await centerOn('sato');
    await selectFromList('kimura');
    await findDetailName('kimura');
    fireEvent.click(within(graphPane()).getByRole('button', { name: BACK_TO_SELF }));
    await waitForCenter('self');
    expect(
      await within(graphPane()).findByText(`${NAME.kimura}さんは今の図には入っていません（詳細は下に出ています）`),
    ).toBeTruthy();
    expect(within(graphPane()).queryByText(/（詳細は右に出ています）/)).toBeNull();
  });

  it('S1-4: 一覧を開いたまま「この人のつながりを見る」を押すと、読み込み中も成功の後も一覧は開いたまま（graph.md §2.6・§8。受入条件外の補足）', async () => {
    const api = installLoggedIn();
    const pending = deferred();
    api.on(PATH.network('sato'), () => pending.promise);
    await openMain();
    await selectFromList('sato');
    await findDetailName('sato');
    expect(peopleList().open).toBe(true);
    fireEvent.click(await within(detailPane()).findByRole('button', { name: VIEW_NETWORK }));
    await waitForCenter('sato');
    await waitFor(() => expect(api.callsOf(PATH.network('sato'))).toHaveLength(1));
    // 読み込み中
    expect(peopleList().open).toBe(true);
    pending.resolve(json(200, NETWORK_SATO));
    // 成功の後（新しい図の一覧に佐藤 花子の1次の人が出る）
    await within(peopleList()).findByRole('button', { name: new RegExp(`^${NAME.kimura}`), hidden: true });
    expect(peopleList().open).toBe(true);
  });
});

describe('選択中の行で自分を選んだ時（graph.md §2.4。サイクル2 デザイン C2-2）', () => {
  function selectionText(): string {
    return text(graphPane().querySelector('.graph-selection'));
  }

  it('S1-3: 自分を選ぶと図の下の行が「あなた（山田 太郎）を選んでいます」（PC。「山田 太郎さん」にしない）（S1-3-20）', async () => {
    installLoggedIn();
    await openMain();
    await selectFromList('self');
    await findDetailName('self');
    await waitFor(() => expect(selectionText()).toBe(`あなた（${NAME.self}）を選んでいます`));
  });

  it('S1-3: スマホ幅でも「あなた（山田 太郎）を選んでいます」と「詳細へ移動」（S1-3-20）', async () => {
    stubMatchMedia(false);
    installLoggedIn();
    await openMain();
    await selectFromList('self');
    await findDetailName('self');
    await waitFor(() => expect(selectionText()).toContain(`あなた（${NAME.self}）を選んでいます`));
    expect(selectionText()).not.toContain(`${NAME.self}さん`);
    expect(within(graphPane().querySelector('.graph-selection') as HTMLElement).getByRole('link', { name: '詳細へ移動' })).toBeTruthy();
  });

  it('S1-3: 中心が自分以外で自分を選んでも「あなた（山田 太郎）を選んでいます」（自分は 佐藤 花子 の図に入っている）（S1-3-20）', async () => {
    installLoggedIn();
    await openMain();
    await centerOn('sato');
    await selectFromList('self');
    await findDetailName('self');
    await waitFor(() => expect(selectionText()).toBe(`あなた（${NAME.self}）を選んでいます`));
  });

  it('S1-3: 自分以外を選んだ時は今までどおり「佐藤 花子さんを選んでいます」（S1-3-20）', async () => {
    installLoggedIn();
    await openMain();
    await selectFromList('sato');
    await findDetailName('sato');
    await waitFor(() => expect(selectionText()).toBe(`${NAME.sato}さんを選んでいます`));
  });
});

describe('選択中の枠（T1-5-02 (3)）', () => {
  it('T1-5: createCy に渡す設定に autounselectify: true がある（T1-5-02 (3)）', async () => {
    installLoggedIn();
    await openMain();
    await waitFor(() => expect(created.length).toBeGreaterThan(0));
    for (const c of created) expect(c.options.autounselectify).toBe(true);
  });

  it('T1-5: createCy に渡す設定に、画素比や描画の都合で結果が変わる機能（hideLabelsOnViewport・hideEdgesOnViewport・textureOnViewport・pixelRatio・motionBlur）が無い（graph-style.md §9.1。T1-5-07）', async () => {
    installLoggedIn();
    await openMain();
    await waitFor(() => expect(created.length).toBeGreaterThan(0));
    for (const c of created) {
      for (const key of ['hideLabelsOnViewport', 'hideEdgesOnViewport', 'textureOnViewport', 'pixelRatio', 'motionBlur']) {
        expect(c.options, key).not.toHaveProperty(key);
      }
    }
  });

  it('T1-5: 一覧で人を選ぶとその人のノードだけが is-selected を持ち、別の人を選ぶと前の人から外れる（T1-5-02 (3)）', async () => {
    installLoggedIn();
    await openMain();
    await selectFromList('sato');
    await waitFor(() => expect(selectedIds(latestCy())).toEqual([ID.sato]));
    await selectFromList('suzuki');
    await waitFor(() => expect(selectedIds(latestCy())).toEqual([ID.suzuki]));
  });

  it('T1-5: ノードの tap で人を選ぶと、その人のノードだけが is-selected を持ち、詳細を読み込む（T1-5-02 (3)・S1-3-20）', async () => {
    const api = installLoggedIn();
    await openMain();
    await waitFor(() => expect(latestCy().$id(ID.tanaka).length).toBe(1));
    act(() => {
      latestCy().$id(ID.tanaka).emit('tap');
    });
    await waitFor(() => expect(selectedIds(latestCy())).toEqual([ID.tanaka]));
    await waitFor(() => expect(api.callsOf(PATH.detail('tanaka'))).toHaveLength(1));
    await findDetailName('tanaka');
  });

  it('T1-5: 中心を変えて図を作り直した後も、選んでいる人が新しい図にいればその人のノードだけが is-selected を持つ（T1-5-02 (3)）', async () => {
    installLoggedIn();
    await openMain();
    await selectFromList('sato');
    await findDetailName('sato');
    fireEvent.click(await within(detailPane()).findByRole('button', { name: VIEW_NETWORK }));
    await waitForCenter('sato');
    // 佐藤 花子 の図でも佐藤 花子（中心）を選んだまま
    await waitFor(() => expect(personNodes(latestCy()).length).toBe(NETWORK_SATO.nodes.length));
    await waitFor(() => expect(selectedIds(latestCy())).toEqual([ID.sato]));
    await selectFromList('suzuki');
    fireEvent.click(within(graphPane()).getByRole('button', { name: BACK_TO_SELF }));
    await waitForCenter('self');
    await waitFor(() => expect(personNodes(latestCy()).length).toBe(NETWORK_SELF.nodes.length));
    await waitFor(() => expect(selectedIds(latestCy())).toEqual([ID.suzuki]));
  });
});

describe('名前の出し分け（T1-5-07 (3)。サイクル1 動作確認の不具合1の回帰）', () => {
  // jsdom ではキャンバスの大きさが 0×0 なので、縮尺は 横・縦 0.39、最初の拡大率 1（graph-style.md §4.4・§9）。
  // 2次・3次の名前が出る拡大率は 0.44 ÷ 0.39 = 1.128、中心・1次が消えるのは 0.5 未満
  const FIT_ALL = '全体を表示';

  function hiddenIds(): string[] {
    return personNodes(latestCy())
      .filter((n) => n.hasClass('label-hidden'))
      .map((n) => n.id())
      .sort();
  }

  function idsOfHop(net: typeof NETWORK_SELF | typeof NETWORK_SATO, pred: (hop: number) => boolean): string[] {
    return net.nodes
      .filter((n) => pred(n.hop))
      .map((n) => n.id)
      .sort();
  }

  function guidesHidden(): boolean {
    return latestCy()
      .nodes()
      .filter((n) => n.hasClass('ring-guide') && n.hasClass('label-hidden')).length > 0;
  }

  async function openAndWaitNodes() {
    installLoggedIn();
    await openMain();
    await waitFor(() => expect(personNodes(latestCy()).length).toBe(NETWORK_SELF.nodes.length));
  }

  it('T1-5: 最初の表示では hop 2・3 の人だけが label-hidden を持ち、輪の目安は持たない（T1-5-07 (3)）', async () => {
    await openAndWaitNodes();
    await waitFor(() => expect(hiddenIds()).toEqual(idsOfHop(NETWORK_SELF, (h) => h >= 2)));
    expect(guidesHidden()).toBe(false);
  });

  it('T1-5: 拡大率を変えて zoom イベントを起こすとクラスが付け外しされ、「全体を表示」で最初の表示の状態に戻る（T1-5-07 (3)）', async () => {
    await openAndWaitNodes();
    await waitFor(() => expect(hiddenIds()).toEqual(idsOfHop(NETWORK_SELF, (h) => h >= 2)));

    act(() => {
      latestCy().zoom(1.14);
    });
    await waitFor(() => expect(hiddenIds()).toEqual([]));

    act(() => {
      latestCy().zoom(0.49);
    });
    await waitFor(() => expect(hiddenIds()).toEqual(idsOfHop(NETWORK_SELF, () => true)));
    expect(guidesHidden()).toBe(false);

    act(() => {
      latestCy().zoom(0.6);
    });
    await waitFor(() => expect(hiddenIds()).toEqual(idsOfHop(NETWORK_SELF, (h) => h >= 2)));

    act(() => {
      latestCy().zoom(0.49);
    });
    await waitFor(() => expect(hiddenIds()).toEqual(idsOfHop(NETWORK_SELF, () => true)));
    fireEvent.click(within(graphPane()).getByRole('button', { name: FIT_ALL }));
    await waitFor(() => expect(latestCy().zoom()).toBeCloseTo(1, 9));
    await waitFor(() => expect(hiddenIds()).toEqual(idsOfHop(NETWORK_SELF, (h) => h >= 2)));
  });

  it('T1-5: 中心を変えて図を作り直すと、新しい要素にもすぐクラスが付く（拡大した後に変えても最初の表示の状態）（T1-5-07 (3)）', async () => {
    await openAndWaitNodes();
    await waitFor(() => expect(hiddenIds()).toEqual(idsOfHop(NETWORK_SELF, (h) => h >= 2)));
    // 拡大率を変えずに中心を変える（前回と同じ出し分けでも、新しい要素には付け直す）
    await centerOn('sato');
    await waitFor(() => expect(personNodes(latestCy()).length).toBe(NETWORK_SATO.nodes.length));
    await waitFor(() => expect(hiddenIds()).toEqual(idsOfHop(NETWORK_SATO, (h) => h >= 2)));
    // 拡大してから中心を戻す
    act(() => {
      latestCy().zoom(1.14);
    });
    await waitFor(() => expect(hiddenIds()).toEqual([]));
    fireEvent.click(within(graphPane()).getByRole('button', { name: BACK_TO_SELF }));
    await waitForCenter('self');
    await waitFor(() => expect(personNodes(latestCy()).length).toBe(NETWORK_SELF.nodes.length));
    await waitFor(() => expect(hiddenIds()).toEqual(idsOfHop(NETWORK_SELF, (h) => h >= 2)));
  });

  it('T1-5: 選択の付け外しは名前の出し分けのクラスを変えない（選択中の名前はスタイルの並びで戻す。graph-style.md §6.1）（T1-5-07 (3)）', async () => {
    await openAndWaitNodes();
    await waitFor(() => expect(hiddenIds()).toEqual(idsOfHop(NETWORK_SELF, (h) => h >= 2)));
    await selectFromList('sato');
    await waitFor(() => expect(selectedIds(latestCy())).toEqual([ID.sato]));
    expect(hiddenIds()).toEqual(idsOfHop(NETWORK_SELF, (h) => h >= 2));
  });
});
