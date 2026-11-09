// 「相手を探す」の画面のテスト（PC）。受入条件 S2-1-20（探す欄）・S2-1-21（候補の一覧）・S2-1-22（候補を選ぶ）・
// S2-1-23（読み込み中・失敗・応答の順）・S2-1-26（結果を消す）
// 画面仕様: docs/design/ui/search.md §1.1・§2・§3・§4・§6（PC は3ペインの左「探す・一覧」。最初は開いている）
// API: GET /search（spec/openapi.yaml 0.5.0）。クエリの書き方（+ か %20 か）は実装に任せ、URLSearchParams で読んで比べる
import { act, cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ERR, apiError, deferred, json, stubMatchMedia } from './test/fake-api';
import {
  GROUP_ID,
  GROUP_NAME,
  ID,
  INTERFACE_CATALOG,
  NAME,
  PATH,
  PATH2,
  installLoggedInWithGroups,
} from './test/fixtures';
import { latestCy, resetCreated } from './test/cy-registry';
import { findDetailHeading, settle } from './test/groups-screen';
import { detailPane, findDetailName, openMain, selectFromList, text } from './test/screen';
import {
  RESULT_A,
  RESULT_B,
  RESULT_EMPTY,
  SEARCH,
  type SearchPeerCandidateBody,
  conditionText,
  groupCandidate,
  groupRow,
  groupRows,
  keywordAlertText,
  keywordInput,
  matchIds,
  openInterfaceFilter,
  peerCandidate,
  peerRow,
  peerRows,
  resultsTitle,
  rowItem,
  searchButton,
  searchCalls,
  searchDetails,
  searchForm,
  searchQuery,
  searchResult,
  setKeyword,
  sidePane,
  sideText,
  subnetSelect,
  submitSearch,
  summaryText,
  waitForResults,
} from './test/search-screen';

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

/** ログイン済み・Sprint 2 の API も答える。GET /search は既定で RESULT_A */
function install() {
  const api = installLoggedInWithGroups();
  api.onPath(SEARCH, json(200, RESULT_A));
  return api;
}

/** 図の点の数・名前の作り物の候補（50人を超える件数の文を確かめる用） */
function manyPeers(n: number): SearchPeerCandidateBody[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `aaaaaaaa-9000-4000-8000-${String(i).padStart(12, '0')}`,
    name: `候補 ${String(i).padStart(2, '0')}`,
    affiliation: '',
    subnet: 'IT',
    similarity: 0,
    hop: null,
    pendingRequest: null,
  })) as SearchPeerCandidateBody[];
}

describe('探す欄（PC。search.md §1.1・§2。S2-1-20）', () => {
  it('S2-1: PC では左のペイン「探す・一覧」（aside.side-pane。見えない見出し h2#side-title「探す・一覧」）に「相手を探す」があり、最初は開いている。見出し h2#search-title「相手を探す」が <details> の外にある（S2-1-20）', async () => {
    install();
    await openMain();
    const side = sidePane();
    expect(side.tagName).toBe('ASIDE');
    expect(text(document.getElementById('side-title'))).toBe('探す・一覧');
    expect(side.getAttribute('aria-labelledby')).toBe('side-title');
    const h = document.getElementById('search-title');
    expect(h?.tagName).toBe('H2');
    expect(text(h)).toBe('相手を探す');
    expect(searchDetails().open).toBe(true);
    expect(searchDetails().contains(h)).toBe(false);
    expect(side.contains(searchForm())).toBe(true);
    expect(searchForm().getAttribute('aria-labelledby')).toBe('search-title');
  });

  it('S2-1: ラベル「キーワード」の欄（type=search）、「インターフェースで絞る」の折りたたみ（最初は閉じる）、ラベル「サブネット」の選択、「探す」（type=submit）がある（S2-1-20）', async () => {
    install();
    await openMain();
    const form = searchForm();
    const q = within(form).getByLabelText('キーワード') as HTMLInputElement;
    expect(q).toBe(keywordInput());
    expect(q.type).toBe('search');
    expect(q.getAttribute('maxlength')).toBeNull();
    expect(within(form).getByLabelText('サブネット')).toBe(subnetSelect());
    const filter = [...form.querySelectorAll('details')].find((d) =>
      text(d.querySelector('summary')).startsWith('インターフェースで絞る'),
    );
    expect(filter).toBeDefined();
    expect(filter!.open).toBe(false);
    expect(searchButton().getAttribute('type')).toBe('submit');
    expect(searchButton().disabled).toBe(false);
  });

  it('S2-1: 「インターフェースで絞る」の中は GET /interfaces の全件（12個）のピルのチェックボックスで、思い・技術・活動の見出しに分かれる（S2-1-20）', async () => {
    install();
    await openMain();
    const d = openInterfaceFilter();
    await waitFor(() => expect(within(d).getAllByRole('checkbox')).toHaveLength(INTERFACE_CATALOG.interfaces.length));
    for (const i of INTERFACE_CATALOG.interfaces) {
      expect(within(d).getByRole('checkbox', { name: i.name })).toBeTruthy();
    }
    const t = text(d);
    expect(t.indexOf('思い')).toBeLessThan(t.indexOf('技術'));
    expect(t.indexOf('技術')).toBeLessThan(t.indexOf('活動'));
  });

  it('S2-1: インターフェースは10個まで選べ、10個を選ぶと残りの2個は disabled（11個目は選べない）。選んだ数が summary に「（10個を選んでいます）」と出る（S2-1-20）', async () => {
    install();
    await openMain();
    const d = openInterfaceFilter();
    await waitFor(() => expect(within(d).getAllByRole('checkbox')).toHaveLength(12));
    const boxes = within(d).getAllByRole('checkbox') as HTMLInputElement[];
    for (const b of boxes.slice(0, 10)) fireEvent.click(b);
    await waitFor(() => expect(boxes.filter((b) => b.checked)).toHaveLength(10));
    expect(boxes.slice(10).every((b) => b.disabled)).toBe(true);
    fireEvent.click(boxes[11]!);
    expect(boxes.filter((b) => b.checked)).toHaveLength(10);
    expect(text(d.querySelector('summary'))).toContain('（10個を選んでいます）');
  });

  it('S2-1: サブネットの選択肢は「すべて」と、GET /peers の subnet から重なりを除き文字コード順に並べたもの（S2-1-20）', async () => {
    install();
    await openMain();
    await waitFor(() => expect(subnetSelect().options.length).toBeGreaterThan(1));
    const options = [...subnetSelect().options].map((o) => o.textContent?.trim());
    expect(options).toEqual(['すべて', 'IT', 'パブリック', '大学', '熊本ヴォルターズ']);
    expect(subnetSelect().value).toBe('');
  });

  it('S2-1: 条件なしで「探す」→ GET /search を1回、q・interfaceId・subnet を付けない（S2-1-20）', async () => {
    const api = install();
    await openMain();
    submitSearch();
    await waitFor(() => expect(searchCalls(api)).toHaveLength(1));
    expect(searchQuery(searchCalls(api)[0]!).keys).toEqual([]);
  });

  it('S2-1: キーワードの欄で Enter を押すと送る（キーボードだけで送れる）。q は入力のまま（前後・間の空白をそのまま）（S2-1-20）', async () => {
    const api = install();
    await openMain();
    const user = userEvent.setup();
    await user.click(keywordInput());
    await user.type(keywordInput(), ' 防災　訓練 {Enter}');
    await waitFor(() => expect(searchCalls(api)).toHaveLength(1));
    expect(searchQuery(searchCalls(api)[0]!).q).toEqual([' 防災　訓練 ']);
  });

  it('S2-1: 選んだインターフェースの id を interfaceId でくり返し、サブネット「IT」を選ぶと subnet=IT（S2-1-20）', async () => {
    const api = install();
    await openMain();
    const d = openInterfaceFilter();
    await waitFor(() => expect(within(d).getAllByRole('checkbox')).toHaveLength(12));
    fireEvent.click(within(d).getByRole('checkbox', { name: 'データ分析' }));
    fireEvent.click(within(d).getByRole('checkbox', { name: '防災訓練' }));
    await waitFor(() => expect([...subnetSelect().options].some((o) => o.value === 'IT')).toBe(true));
    fireEvent.change(subnetSelect(), { target: { value: 'IT' } });
    submitSearch('防災');
    await waitFor(() => expect(searchCalls(api)).toHaveLength(1));
    const q = searchQuery(searchCalls(api)[0]!);
    expect(q.q).toEqual(['防災']);
    expect(q.interfaceId.sort()).toEqual(
      INTERFACE_CATALOG.interfaces
        .filter((i) => i.name === 'データ分析' || i.name === '防災訓練')
        .map((i) => i.id)
        .sort(),
    );
    expect(q.subnet).toEqual(['IT']);
  });

  it('S2-1: キーワードが前後の空白を除いて 51 コードポイント → GET /search を呼ばず、欄の下に「キーワードは50文字までにしてください（今は 51文字です）。」（role=alert）、フォーカスは欄。書き換えると消える（S2-1-20）', async () => {
    const api = install();
    await openMain();
    submitSearch('　' + 'あ'.repeat(51) + ' ');
    await waitFor(() => expect(keywordAlertText()).toBe('キーワードは50文字までにしてください（今は 51文字です）。'));
    expect(document.activeElement).toBe(keywordInput());
    await settle();
    expect(searchCalls(api)).toHaveLength(0);
    // 数は今の文字数
    submitSearch('😀'.repeat(52));
    await waitFor(() => expect(keywordAlertText()).toBe('キーワードは50文字までにしてください（今は 52文字です）。'));
    setKeyword('防災');
    await waitFor(() => expect(keywordAlertText()).toBe(''));
    expect(searchCalls(api)).toHaveLength(0);
  });

  it('S2-1: ちょうど 50 コードポイント（1コードポイントの絵文字を含む。UTF-16 では 51 単位以上）は送る（S2-1-20）', async () => {
    const api = install();
    await openMain();
    const q = `${'😀'.repeat(10)}${'あ'.repeat(40)}`;
    expect([...q].length).toBe(50);
    submitSearch(q);
    await waitFor(() => expect(searchCalls(api)).toHaveLength(1));
    expect(searchQuery(searchCalls(api)[0]!).q).toEqual([q]);
    expect(keywordAlertText()).toBe('');
  });

  it('S2-1: 「何も入れずに探すと、まだつながっていない全員を、似ている順に出します。」の補足がある。「Jaccard」「ホップ」「スコア」は出さない（S2-1-20）', async () => {
    install();
    await openMain();
    expect(text(searchForm())).toContain('何も入れずに探すと、まだつながっていない全員を、似ている順に出します。');
    submitSearch();
    await waitForResults();
    expect(sideText()).not.toMatch(/Jaccard|ホップ|スコア/);
  });
});

describe('候補の一覧（search.md §3。S2-1-21）', () => {
  it('S2-1: ピアの一覧は応答の peers の順で、行に名前・所属・サブネット・「似ている度 50%」・「あなたから2次」・札が出る。null は「あなたから3次より遠い」、1/3 は 33%（S2-1-21）', async () => {
    install();
    await openMain();
    submitSearch('防災');
    await waitForResults();
    expect(peerRows().map((b) => [NAME.sato, NAME.kimura, NAME.takahashi].find((n) => text(b).startsWith(n)))).toEqual([
      NAME.sato,
      NAME.kimura,
      NAME.takahashi,
    ]);
    const sato = text(rowItem(peerRow('sato')));
    expect(sato).toContain('似ている度 50%');
    expect(sato).toContain('市民活動センター・パブリック');
    expect(sato).toContain('あなたから2次');
    expect(sato).toContain('申請中');
    const kimura = text(rowItem(peerRow('kimura')));
    expect(kimura).toContain('似ている度 33%');
    expect(kimura).toContain('あなたから3次より遠い');
    expect(kimura).toContain('申請が届いています');
    const takahashi = text(rowItem(peerRow('takahashi')));
    expect(takahashi).toContain('似ている度 0%');
    expect(takahashi).toContain('あなたから3次');
    // hop 3 を null と取り違えて「あなたから3次より遠い」と出す誤りを通さない（テスト設計レビュー C1 要修正）
    expect(takahashi).not.toContain('より遠い');
    expect(takahashi).not.toContain('申請');
  });

  it('S2-1: 所属が空のピアは「パブリック」のようにサブネットだけ（S2-1-21）', async () => {
    const api = install();
    api.onPath(SEARCH, json(200, searchResult([peerCandidate('tanaka', { similarity: 0, hop: 2 })], [])));
    await openMain();
    submitSearch();
    await waitForResults();
    expect(text(peerRow('tanaka'))).toContain('IT');
    expect(text(peerRow('tanaka'))).not.toContain('・IT');
  });

  it('S2-1: ピアグループの一覧は groups の順で、行に名前・目的（改行は空白）・「メンバー 4人」・似ている度・札が出て、何次かは出ない（S2-1-21）', async () => {
    install();
    await openMain();
    submitSearch();
    await waitForResults();
    expect(groupRows()).toHaveLength(2);
    expect(text(groupRows()[0])).toContain(GROUP_NAME.kodomo);
    expect(text(groupRows()[1])).toContain(GROUP_NAME.lab);
    const kodomo = rowItem(groupRow('kodomo'));
    expect(text(kodomo)).toContain('子どもの居場所づくりの目的です。 二行目の目的です。');
    // 改行は空白に替える: text() は空白をまとめるので、目的の要素の文字をそのまま読んで確かめる（テスト設計レビュー C1 要修正）
    const purposeEl = document.getElementById(`cand-purpose-${GROUP_ID.kodomo}`);
    expect(purposeEl).not.toBeNull();
    expect(purposeEl!.textContent).not.toMatch(/[\n\r]/);
    expect(purposeEl!.textContent).toContain('子どもの居場所づくりの目的です。 二行目の目的です。');
    expect(purposeEl!.querySelector('br')).toBeNull();
    expect(text(kodomo)).toContain('メンバー 4人');
    expect(text(kodomo)).toContain('似ている度 25%');
    expect(text(kodomo)).toContain('誘われています');
    expect(text(kodomo)).not.toMatch(/あなたから/);
    expect(text(rowItem(groupRow('lab')))).toContain('あなたへの申請を相談中');
  });

  it('S2-1: グループの札 — outgoing「申請中」、incoming・to「申請が届いています」、申請と誘いの両方は 申請 → 誘い の順（S2-1-21）', async () => {
    const api = install();
    api.onPath(
      SEARCH,
      json(
        200,
        searchResult(
          [],
          [
            groupCandidate('kodomo', {
              similarity: 0.25,
              memberCount: 4,
              pendingRequest: { direction: 'outgoing', stage: 'to' },
              invitedBy: 'sato',
            }),
            groupCandidate('lab', {
              similarity: 0,
              memberCount: 3,
              pendingRequest: { direction: 'incoming', stage: 'to' },
            }),
          ],
        ),
      ),
    );
    await openMain();
    submitSearch();
    await waitForResults();
    const kodomo = text(rowItem(groupRow('kodomo')));
    expect(kodomo).toContain('申請中');
    expect(kodomo.indexOf('申請中')).toBeLessThan(kodomo.indexOf('誘われています'));
    expect(text(rowItem(groupRow('lab')))).toContain('申請が届いています');
    expect(text(rowItem(groupRow('lab')))).not.toContain('相談中');
  });

  it('S2-1: グループの行のボタンの名前は aria-label「子どもの居場所づくり 似ている度 25% メンバー 4人 誘われています …」で始まり目的を含まない。目的（全文）は aria-describedby で結ぶ（S2-1-21）', async () => {
    install();
    await openMain();
    submitSearch();
    await waitForResults();
    const row = groupRow('kodomo');
    const label = row.getAttribute('aria-label') ?? '';
    expect(label.startsWith(`${GROUP_NAME.kodomo} 似ている度 25% メンバー 4人 誘われています`)).toBe(true);
    expect(label).not.toContain('目的です');
    const describedBy = row.getAttribute('aria-describedby');
    expect(describedBy).toBeTruthy();
    const purpose = document.getElementById(describedBy!);
    expect(text(purpose)).toContain('子どもの居場所づくりの目的です。');
    expect(text(purpose)).toContain('二行目の目的です。');
  });

  it('S2-1: 見出し「ピア（3人）」「ピアグループ（2個）」（h4）と、件数の読み上げ「ピア 3人・ピアグループ 2個が見つかりました。」（role=status）（S2-1-21）', async () => {
    install();
    await openMain();
    submitSearch();
    await waitForResults();
    const side = sidePane();
    expect(within(side).getByRole('heading', { level: 4, name: 'ピア（3人）' })).toBeTruthy();
    expect(within(side).getByRole('heading', { level: 4, name: 'ピアグループ（2個）' })).toBeTruthy();
    expect(summaryText()).toBe('ピア 3人・ピアグループ 2個が見つかりました。');
    expect(document.querySelector('.search-summary')?.getAttribute('role')).toBe('status');
    expect(text(resultsTitle())).toBe('探した結果');
  });

  it('S2-1: 0件の時は「当てはまるピアはいません。」「当てはまるピアグループはありません。」、件数は「ピア 0人・ピアグループ 0個でした。」（S2-1-21）', async () => {
    const api = install();
    api.onPath(SEARCH, json(200, RESULT_EMPTY));
    await openMain();
    submitSearch('見つからない言葉');
    await waitForResults();
    expect(sideText()).toContain('当てはまるピアはいません。');
    expect(sideText()).toContain('当てはまるピアグループはありません。');
    expect(summaryText()).toBe('ピア 0人・ピアグループ 0個でした。');
  });

  it('S2-1: 総数が件数より多い時「似ている順に、先頭の50人を出しています（全部で 60人）。」、グループは「…先頭の50個を出しています（全部で 58個）。」（S2-1-21）', async () => {
    const api = install();
    const groups = Array.from({ length: 50 }, (_, i) => ({
      ...groupCandidate('kodomo', { similarity: 0, memberCount: 1 }),
      id: `bbbbbbbb-9000-4000-8000-${String(i).padStart(12, '0')}`,
      name: `会 ${String(i).padStart(2, '0')}`,
    }));
    api.onPath(SEARCH, json(200, searchResult(manyPeers(50), groups, { peerTotal: 60, groupTotal: 58 })));
    await openMain();
    submitSearch();
    await waitForResults();
    expect(sideText()).toContain('似ている順に、先頭の50人を出しています（全部で 60人）。');
    expect(sideText()).toContain('似ている順に、先頭の50個を出しています（全部で 58個）。');
    expect(peerRows()).toHaveLength(50);
    expect(groupRows()).toHaveLength(50);
  });

  it('S2-1: サブネットを選んで探した時は「サブネット「IT」の人がメンバーにいるピアグループです。」。条件の行は「条件: キーワード「防災」・インターフェース 1個・サブネット「IT」」（S2-1-21）', async () => {
    install();
    await openMain();
    const d = openInterfaceFilter();
    await waitFor(() => expect(within(d).getAllByRole('checkbox')).toHaveLength(12));
    fireEvent.click(within(d).getByRole('checkbox', { name: 'データ分析' }));
    await waitFor(() => expect([...subnetSelect().options].some((o) => o.value === 'IT')).toBe(true));
    fireEvent.change(subnetSelect(), { target: { value: 'IT' } });
    submitSearch('防災');
    await waitForResults();
    expect(sideText()).toContain('サブネット「IT」の人がメンバーにいるピアグループです。');
    expect(conditionText()).toBe('条件: キーワード「防災」・インターフェース 1個・サブネット「IT」');
  });

  it('S2-1: 条件なしで探した時は条件の行が「条件: なし（まだつながっていない全員）」で、サブネットの補足は出ない（S2-1-21）', async () => {
    install();
    await openMain();
    submitSearch();
    await waitForResults();
    expect(conditionText()).toBe('条件: なし（まだつながっていない全員）');
    expect(sideText()).not.toContain('の人がメンバーにいるピアグループ');
  });
});

describe('候補を選ぶ（search.md §6。S2-1-22）', () => {
  it('S2-1: ピアの行を選ぶ → GET /peers/<id> を1回、その人の詳細が出て「つながる」の欄がある。network は呼ばない。行は aria-current="true" で、右に「詳細へ移動」（#detail-title へのリンク）（S2-1-22）', async () => {
    const api = install();
    await openMain();
    submitSearch();
    await waitForResults();
    const netBefore = api.callsOf(PATH.network('self')).length;
    // fireEvent.click はフォーカスを動かさないので、押す前に行へフォーカスを置く（テスト設計レビュー C1 提案。body では通さない）
    peerRow('sato').focus();
    fireEvent.click(peerRow('sato'));
    await findDetailName('sato');
    expect(api.callsOf(PATH.detail('sato'))).toHaveLength(1);
    expect(detailPane().querySelector('section.connect')).not.toBeNull();
    await settle();
    expect(api.callsOf(PATH.network('self'))).toHaveLength(netBefore);
    expect(peerRow('sato').getAttribute('aria-current')).toBe('true');
    const jump = within(rowItem(peerRow('sato'))).getByRole('link', { name: '詳細へ移動' });
    expect(jump.getAttribute('href')).toBe('#detail-title');
    // フォーカスは行に残る（続けて別の候補を選べる。search.md §6。再描画でフォーカスを失う誤りを通さない）
    expect(document.activeElement).toBe(peerRow('sato'));
  });

  it('S2-1: ピアグループの行を選ぶ → GET /peer-groups/<id> を1回、グループの詳細が出る。network は呼ばない（S2-1-22）', async () => {
    const api = install();
    await openMain();
    submitSearch();
    await waitForResults();
    const netBefore = api.callsOf(PATH.network('self')).length;
    fireEvent.click(groupRow('kodomo'));
    await findDetailHeading(GROUP_NAME.kodomo);
    expect(api.callsOf(PATH2.group(GROUP_ID.kodomo))).toHaveLength(1);
    expect(detailPane().querySelector('section.connect')).not.toBeNull();
    await settle();
    expect(api.callsOf(PATH.network('self'))).toHaveLength(netBefore);
    expect(groupRow('kodomo').getAttribute('aria-current')).toBe('true');
  });

  it('S2-1: 同じ行をもう一度押しても詳細を取り直さない（S2-1-22）', async () => {
    const api = install();
    await openMain();
    submitSearch();
    await waitForResults();
    fireEvent.click(peerRow('sato'));
    await findDetailName('sato');
    fireEvent.click(peerRow('sato'));
    await settle();
    expect(api.callsOf(PATH.detail('sato'))).toHaveLength(1);
  });

  it('S2-1: 選んだ候補が図の一覧にもいれば、図の一覧の行も aria-current（S2-1-22）', async () => {
    install();
    await openMain();
    submitSearch();
    await waitForResults();
    fireEvent.click(peerRow('sato'));
    await findDetailName('sato');
    await selectFromList('sato');
    const listRow = within(document.querySelector('details.graph-people') as HTMLElement).getByRole('button', {
      name: new RegExp(`^${NAME.sato}`),
      hidden: true,
    });
    expect(listRow.getAttribute('aria-current')).toBe('true');
  });
});

describe('読み込み中・失敗・応答の順（search.md §4。S2-1-23）', () => {
  it('S2-1: 初めて探した時は応答まで「探しています…」（role=status。data-state="checking"）、一覧は無い（S2-1-23）', async () => {
    const api = install();
    const hold = deferred();
    api.onPath(SEARCH, () => hold.promise);
    await openMain();
    // fireEvent.click はフォーカスを動かさないので、押す前に「探す」へフォーカスを置く（テスト設計レビュー C1 提案）
    searchButton().focus();
    submitSearch();
    await waitFor(() => expect(sideText()).toContain('探しています…'));
    const status = [...sidePane().querySelectorAll<HTMLElement>('.status')].find((s) =>
      text(s).includes('探しています…'),
    );
    expect(status?.getAttribute('role')).toBe('status');
    expect(status?.getAttribute('data-state')).toBe('checking');
    expect(peerRows()).toHaveLength(0);
    await act(async () => {
      hold.resolve(json(200, RESULT_A));
    });
    await waitForResults();
    expect(sideText()).not.toContain('探しています…');
    // 利用者が探した時はフォーカスを動かさない（「探す」のボタンかキーワードの欄に残る）
    // body は通さない（再描画でフォーカスを失う誤りを見つける。search.md §4）
    expect(document.activeElement === searchButton() || document.activeElement === keywordInput()).toBe(true);
  });

  it('S2-1: 前の結果がある時に探し直す → 応答までは前の一覧を残したまま「探しています…」を出す（S2-1-23）', async () => {
    const api = install();
    await openMain();
    submitSearch();
    await waitForResults();
    const hold = deferred();
    api.onPath(SEARCH, () => hold.promise);
    submitSearch('防災');
    await waitFor(() => expect(sideText()).toContain('探しています…'));
    expect(peerRows()).toHaveLength(3);
    await act(async () => {
      hold.resolve(json(200, RESULT_B));
    });
    await waitFor(() => expect(peerRows()).toHaveLength(1));
    expect(sideText()).not.toContain('探しています…');
  });

  for (const [label, reply, message] of [
    ['503', () => ERR.dbUnavailable(), 'データベースに接続できません'],
    ['API_UNREACHABLE（届かない）', () => 'unreachable' as const, 'APIに接続できません'],
  ] as const) {
    it(`S2-1: ${label} → 一覧を消し、エラーの文（${message}）と「もう一度探す」が出る。図・詳細は使える（S2-1-23）`, async () => {
      const api = install();
      await openMain();
      submitSearch();
      await waitForResults();
      api.onPath(SEARCH, reply);
      submitSearch('防災');
      await waitFor(() => expect(sideText()).toContain(message));
      expect(peerRows()).toHaveLength(0);
      expect(groupRows()).toHaveLength(0);
      expect(within(sidePane()).getByRole('button', { name: 'もう一度探す' })).toBeTruthy();
      // 図の一覧から選べる（図・詳細は使える）
      await selectFromList('sato');
      await findDetailName('sato');
    });
  }

  it('S2-1: 「もう一度探す」は同じ条件で送り直し、押すとフォーカスは「探した結果」の見出し（#search-results-title、tabindex=-1）（S2-1-23）', async () => {
    const api = install();
    await openMain();
    api.onPath(SEARCH, ERR.dbUnavailable());
    submitSearch('防災');
    const retry = await within(sidePane()).findByRole('button', { name: 'もう一度探す' });
    // 入力欄を書き換えても、失敗した要求と同じ条件で送り直す
    setKeyword('別の言葉');
    api.onPath(SEARCH, json(200, RESULT_A));
    fireEvent.click(retry);
    await waitFor(() => expect(searchCalls(api)).toHaveLength(2));
    expect(searchQuery(searchCalls(api)[1]!).q).toEqual(['防災']);
    expect(resultsTitle()?.getAttribute('tabindex')).toBe('-1');
    await waitFor(() => expect(document.activeElement).toBe(resultsTitle()));
    await waitForResults();
  });

  it('S2-1: 400 VALIDATION_ERROR は同じ形でエラーの文を出すが「もう一度探す」は出さない（S2-1-23）', async () => {
    const api = install();
    api.onPath(SEARCH, apiError(400, 'VALIDATION_ERROR', '入力が正しくありません'));
    await openMain();
    submitSearch('防災');
    await waitFor(() => expect(sideText()).toContain('入力が正しくありません'));
    expect(sideText()).toContain('条件を見直して、もう一度探してください');
    expect(within(sidePane()).queryByRole('button', { name: 'もう一度探す' })).toBeNull();
  });

  it('S2-1: 応答の前に探し直す → 最後の要求の応答だけを使う（前の応答が後から届いても一覧・強調・読み上げを替えない）（S2-1-23）', async () => {
    const api = install();
    const first = deferred();
    const second = deferred();
    let n = 0;
    api.onPath(SEARCH, () => (++n === 1 ? first.promise : second.promise));
    await openMain();
    submitSearch('防災');
    await waitFor(() => expect(searchCalls(api)).toHaveLength(1));
    submitSearch('訓練');
    await waitFor(() => expect(searchCalls(api)).toHaveLength(2));
    await act(async () => {
      second.resolve(json(200, RESULT_B));
    });
    await waitFor(() => expect(peerRows()).toHaveLength(1));
    expect(summaryText()).toBe('ピア 1人・ピアグループ 0個が見つかりました。');
    await waitFor(() => expect(matchIds(latestCy())).toEqual([ID.takahashi]));
    await act(async () => {
      first.resolve(json(200, RESULT_A));
    });
    await settle();
    expect(peerRows()).toHaveLength(1);
    expect(summaryText()).toBe('ピア 1人・ピアグループ 0個が見つかりました。');
    expect(conditionText()).toBe('条件: キーワード「訓練」');
    // 図の強調も後の応答（RESULT_B）の候補のまま（テスト設計レビュー C1 要修正）
    expect(matchIds(latestCy())).toEqual([ID.takahashi]);
  });
});

describe('結果を消す（search.md §3.1。S2-1-26）', () => {
  it('S2-1: 結果がある時だけ「結果を消す」が出る。押す → 一覧・件数・条件の行が消え「条件を入れて「探す」を押すと、ここに候補が出ます。…」。入力は残り、フォーカスはキーワードの欄。GET /search は呼ばない（S2-1-26）', async () => {
    const api = install();
    await openMain();
    expect(within(sidePane()).queryByRole('button', { name: '結果を消す' })).toBeNull();
    expect(sideText()).toContain('条件を入れて「探す」を押すと、ここに候補が出ます。');
    await waitFor(() => expect([...subnetSelect().options].some((o) => o.value === 'IT')).toBe(true));
    fireEvent.change(subnetSelect(), { target: { value: 'IT' } });
    submitSearch('防災');
    await waitForResults();
    const calls = searchCalls(api).length;
    fireEvent.click(within(sidePane()).getByRole('button', { name: '結果を消す' }));
    await waitFor(() => expect(peerRows()).toHaveLength(0));
    expect(groupRows()).toHaveLength(0);
    expect(summaryText()).toBe('');
    expect(conditionText()).toBe('');
    expect(sideText()).toContain('条件を入れて「探す」を押すと、ここに候補が出ます。候補は図でも黄色の輪で示します。');
    expect(keywordInput().value).toBe('防災');
    expect(subnetSelect().value).toBe('IT');
    expect(document.activeElement).toBe(keywordInput());
    await settle();
    expect(searchCalls(api)).toHaveLength(calls);
    expect(within(sidePane()).queryByRole('button', { name: '結果を消す' })).toBeNull();
  });

  it('S2-1: 結果があり条件を変えて「探す」の応答待ちの間に「結果を消す」→「探しています…」も消えて、まだ探していない時の文になり、後から応答が届いても一覧・件数・条件の行・図の match は戻らない（S2-1-26）', async () => {
    const api = install();
    await openMain();
    submitSearch();
    await waitForResults();
    const hold = deferred();
    api.onPath(SEARCH, () => hold.promise);
    submitSearch('防災');
    await waitFor(() => expect(sideText()).toContain('探しています…'));
    fireEvent.click(within(sidePane()).getByRole('button', { name: '結果を消す' }));
    await waitFor(() => expect(sideText()).not.toContain('探しています…'));
    expect(sideText()).toContain('条件を入れて「探す」を押すと、ここに候補が出ます。');
    await act(async () => {
      hold.resolve(json(200, RESULT_B));
    });
    await settle();
    expect(peerRows()).toHaveLength(0);
    expect(summaryText()).toBe('');
    expect(conditionText()).toBe('');
    // 図の強調も0個のまま（テスト設計レビュー C1 要修正）
    expect(matchIds(latestCy())).toEqual([]);
  });
});

describe('文言（search.md §2 の注意）', () => {
  it('S2-1: 行の文言に詳細と同じ「似ている度」を使う。佐藤 花子の詳細の似ている度（2/3 → 67%）とは別に、一覧は応答の similarity を四捨五入（S2-1-21）', async () => {
    const api = install();
    api.onPath(SEARCH, json(200, searchResult([peerCandidate('sato', { similarity: 2 / 3, hop: 2 })], [])));
    await openMain();
    submitSearch();
    await waitForResults();
    expect(text(peerRow('sato'))).toContain('似ている度 67%');
  });
});
