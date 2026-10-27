// ログイン画面の絞り込みの画面のテスト。受入条件 S1-1-29（サイクル2で新設）
// 画面仕様: docs/design/ui/login.md §2.3・§3.3。純関数は login/filter.test.ts で同じ例を直接確かめる
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { json, stubMatchMedia } from './test/fake-api';
import { PATH, installLoggedOut } from './test/fixtures';
import { LOGIN_TITLE, text, waitForScreen } from './test/screen';
import { resetCreated } from './test/cy-registry';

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

/**
 * 絞り込み用の一覧（応答の順: サブネット → 名前）。2つ以上のサブネットに、漢字の名前と、
 * 英字（IT・NPO）・カタカナ（全角のデータ・半角のｶﾌｪ）を含む所属の人を入れる
 */
function p(n: number, name: string, affiliation: string, subnet: string) {
  return { id: `bbbbbbbb-0000-4000-8000-00000000000${n}`, name, affiliation, subnet };
}
const FILTER_PEERS = [
  p(1, '鈴木 一郎', '地域の IT 企業', 'IT'),
  p(2, '田中 三郎', 'データ分析ラボ', 'IT'),
  p(3, '佐藤 花子', '市民活動センター', 'パブリック'),
  p(4, '高橋 四郎', 'ｶﾌｪ経営', 'パブリック'),
  p(5, '山田 太郎', 'まちづくり NPO', '熊本ヴォルターズ'),
  p(6, '木村 五郎', '大学', '大学'),
];
const TOTAL = FILTER_PEERS.length;

function loginCard(): HTMLElement {
  return screen.getByRole('heading', { level: 2, name: LOGIN_TITLE }).closest('section') as HTMLElement;
}

function filterInput(): HTMLInputElement {
  return within(loginCard()).getByLabelText('名前・所属で絞り込む') as HTMLInputElement;
}

/** 偽の時計を進める（件数の行の 500ms。受入条件 S1-1-29「偽の時計で 500ms 進めてから確かめる」） */
function advance(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

/** 一覧に出ている人の名前（上から） */
function listedNames(): string[] {
  return [...loginCard().querySelectorAll('.peer-option__name')].map((el) => text(el));
}

/** サブネットの見出し（上から。例「IT（2人）」） */
function groupHeadings(): string[] {
  return [...loginCard().querySelectorAll('.peer-group__title')].map((el) => text(el));
}

function countLine(): string {
  return text(loginCard().querySelector('.login-count'));
}

async function openLogin() {
  const api = installLoggedOut();
  api.on(PATH.peers, json(200, { peers: FILTER_PEERS }));
  render(<App />);
  await waitForScreen('login');
  await within(loginCard()).findByRole('button', { name: /^山田 太郎/ });
  return api;
}

function type(value: string) {
  fireEvent.change(filterInput(), { target: { value } });
}

describe('ログイン画面の絞り込み（S1-1-29）', () => {
  it('S1-1: 入力の前は全員とすべてのサブネットの見出しが出て、件数の行は「6人中 6人を表示」（S1-1-29）', async () => {
    await openLogin();
    expect(listedNames()).toEqual(FILTER_PEERS.map((x) => x.name));
    expect(groupHeadings()).toEqual(['IT（2人）', 'パブリック（2人）', '熊本ヴォルターズ（1人）', '大学（1人）']);
    expect(countLine()).toBe(`${TOTAL}人中 ${TOTAL}人を表示`);
    // 件数の行は読み上げ用の role="status"（login.md §3.3）
    expect(loginCard().querySelector('.login-count')?.getAttribute('role')).toBe('status');
  });

  const cases: [string, string, string[], string[]][] = [
    ['空白なしの「山田太郎」で「山田 太郎」が残る', '山田太郎', ['山田 太郎'], ['熊本ヴォルターズ（1人）']],
    ['全角の空白入りの「山田　太郎」でも残る', '山田　太郎', ['山田 太郎'], ['熊本ヴォルターズ（1人）']],
    ['全角の「ｉｔ」で所属に「IT」を含む人が残る', 'ｉｔ', ['鈴木 一郎'], ['IT（1人）']],
    ['半角の「ﾃﾞｰﾀ」で所属に「データ」を含む人が残る', 'ﾃﾞｰﾀ', ['田中 三郎'], ['IT（1人）']],
    ['全角の「カフェ」で所属に半角の「ｶﾌｪ」を含む人が残る', 'カフェ', ['高橋 四郎'], ['パブリック（1人）']],
    ['小文字の「npo」で所属の「NPO」の人が残る', 'npo', ['山田 太郎'], ['熊本ヴォルターズ（1人）']],
    [
      '名前の一部「花子」で 佐藤 花子 だけが残り、残る人がいないサブネットは見出しごと隠れる',
      '花子',
      ['佐藤 花子'],
      ['パブリック（1人）'],
    ],
    [
      '名前の一部「郎」で、名前に含む人だけが残る（佐藤 花子 は消え、パブリックの見出しは1人に）',
      '郎',
      ['鈴木 一郎', '田中 三郎', '高橋 四郎', '山田 太郎', '木村 五郎'],
      ['IT（2人）', 'パブリック（1人）', '熊本ヴォルターズ（1人）', '大学（1人）'],
    ],
  ];
  for (const [label, query, names, headings] of cases) {
    it(`S1-1: ${label}。一覧と見出しの人数は入力のたびにすぐ変わる（S1-1-29）`, async () => {
      await openLogin();
      type(query);
      expect(listedNames()).toEqual(names);
      expect(groupHeadings()).toEqual(headings);
    });
  }

  it('S1-1: 件数の行は入力が止まってから 500ms 後に絞り込み後の人数になる（偽の時計で 500ms 進めてから確かめる）（S1-1-29）', async () => {
    await openLogin();
    vi.useFakeTimers();
    type('山');
    act(() => {
      vi.advanceTimersByTime(200);
    });
    // 入力が続いた（止まっていない）
    type('山田');
    act(() => {
      vi.advanceTimersByTime(499);
    });
    // 最後の入力から 499ms では、まだ前の人数のまま（1文字ごとに読み上げない。login.md §3.3）
    expect(countLine()).toBe(`${TOTAL}人中 ${TOTAL}人を表示`);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(countLine()).toBe(`${TOTAL}人中 1人を表示`);
    // 一覧は入力のたびにすぐ絞られている
    expect(listedNames()).toEqual(['山田 太郎']);
  });

  it('S1-1: 当てはまる人が0人なら「「（入力した文字）」に当てはまる人はいません」を出し、入力欄は残る。件数の行は 500ms 後に 0人（偽の時計）（S1-1-29）', async () => {
    await openLogin();
    vi.useFakeTimers();
    type('ＸＹＺ存在しない');
    expect(listedNames()).toEqual([]);
    expect(groupHeadings()).toEqual([]);
    // 括弧の中は入力した文字のまま（正規化した後の文字ではない。login.md §2.3）
    expect(within(loginCard()).getByText('「ＸＹＺ存在しない」に当てはまる人はいません')).toBeTruthy();
    expect(filterInput().value).toBe('ＸＹＺ存在しない');
    advance(499);
    expect(countLine()).toBe(`${TOTAL}人中 ${TOTAL}人を表示`);
    advance(1);
    expect(countLine()).toBe(`${TOTAL}人中 0人を表示`);
  });

  it('S1-1: 入力を空にすると全員に戻る（一覧・見出し・件数の行。件数の行は偽の時計で 500ms 後）（S1-1-29）', async () => {
    await openLogin();
    vi.useFakeTimers();
    type('ﾃﾞｰﾀ');
    expect(listedNames()).toEqual(['田中 三郎']);
    advance(500);
    expect(countLine()).toBe(`${TOTAL}人中 1人を表示`);
    type('');
    expect(listedNames()).toEqual(FILTER_PEERS.map((x) => x.name));
    expect(groupHeadings()).toEqual(['IT（2人）', 'パブリック（2人）', '熊本ヴォルターズ（1人）', '大学（1人）']);
    advance(499);
    expect(countLine()).toBe(`${TOTAL}人中 1人を表示`);
    advance(1);
    expect(countLine()).toBe(`${TOTAL}人中 ${TOTAL}人を表示`);
  });

  it('S1-1: 半角・全角の空白だけの入力は空と同じく全員で、「当てはまる人はいません」にならない（件数の行も偽の時計で 500ms 後に全員）（S1-1-29）', async () => {
    await openLogin();
    vi.useFakeTimers();
    // 先に1人に絞ってから空白だけにする（件数の行が「全員」に戻ることで、空白だけを空と同じに扱うことを確かめる）
    type('ﾃﾞｰﾀ');
    advance(500);
    expect(countLine()).toBe(`${TOTAL}人中 1人を表示`);
    type(' 　 ');
    expect(listedNames()).toEqual(FILTER_PEERS.map((x) => x.name));
    expect(within(loginCard()).queryByText(/当てはまる人はいません/)).toBeNull();
    advance(500);
    expect(countLine()).toBe(`${TOTAL}人中 ${TOTAL}人を表示`);
  });

  it('S1-1: 入力欄で Enter を押しても POST /session を呼ばない（1人に絞れていても）（S1-1-29）', async () => {
    const api = await openLogin();
    type('山田太郎');
    expect(listedNames()).toEqual(['山田 太郎']);
    const input = filterInput();
    input.focus();
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });
    fireEvent.keyPress(input, { key: 'Enter', code: 'Enter', charCode: 13 });
    fireEvent.keyUp(input, { key: 'Enter', code: 'Enter' });
    // フォームの送信として扱われる作りでも見逃さないよう、入力欄を含むフォームがあれば submit も起こす
    const form = input.closest('form');
    if (form) fireEvent.submit(form);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(api.callsOf(PATH.login)).toHaveLength(0);
    expect(document.querySelector('[data-screen]')?.getAttribute('data-screen')).toBe('login');
  });

  it('S1-1: 絞り込んだ後の一覧から選ぶと、その人の id で POST /session を呼ぶ（S1-1-29・S1-1-21）', async () => {
    const api = await openLogin();
    type('ｶﾌｪ');
    fireEvent.click(within(loginCard()).getByRole('button', { name: /^高橋 四郎/ }));
    await waitFor(() => expect(api.callsOf(PATH.login)).toHaveLength(1));
    expect(api.callsOf(PATH.login)[0]!.body).toEqual({ peerId: FILTER_PEERS[3]!.id });
  });
});
