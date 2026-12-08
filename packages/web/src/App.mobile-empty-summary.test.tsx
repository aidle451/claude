// スマホでつながりが無い時は、人数のまとめの代わりに空の文を見せる（Sprint 7 T7-5 の案1。sprint-7.md 範囲の線引き 6）の画面のテスト。
// 受入条件 T7-5-05（文言・読み上げは1回だけ）・T7-5-07（まとめの出る・出ない、行き来）・T7-5-03 の jsdom で確かめられる所（帯の中の文は見た目だけ隠す）。
// 画面仕様: mobile.md §17（§17.2 出す時・戻る時、§17.3 DOM、§17.5 読み上げ、§17.8 確かめ方）、graph.md §3 の空の行・§6。
// 箱の重なり（T7-5-02）と 200% の見え方は E2E（e2e/empty-message.spec.ts）と動作確認で確かめる。
// 「見た目だけ隠す」は、visually-hidden のクラスか、`.graph-summary-row[data-empty='true']` の子の規則で同じ定型（position: absolute と clip-path）を
// 当てるかのどちらでもよい（mobile.md §17.3）。jsdom は CSS を当てないので、規則の有無は CSS の文字で確かめる
import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ERR, deferred, json, stubMatchMedia } from './test/fake-api';
import { ID, NAME, NETWORK_SELF, NETWORK_SELF_EMPTY, PATH, installLoggedIn } from './test/fixtures';
import { latestCy, personNodes, resetCreated } from './test/cy-registry';
import { allCssRules, cssValueOf } from './test/css-rules';
import { detailPane, findDetailName, graphPane, openMain, text, waitForCenter, waitForScreen } from './test/screen';
import { createElement } from 'react';
import App from './App';

vi.mock('./graph/createCy', async () => {
  const m = await import('./test/cy-registry');
  return { createCy: await m.loadFakeCreateCy() };
});

beforeEach(() => {
  resetCreated();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const SELF_EMPTY_TEXT = 'あなたには、まだつながりがありません';
const SATO_EMPTY_TEXT = `${NAME.sato}さんには、まだつながりがありません`;

/** 佐藤 花子が中心で、つながりの無い図（中心だけ） */
const NETWORK_SATO_EMPTY = {
  ...NETWORK_SELF_EMPTY,
  center: ID.sato,
  nodes: [{ id: ID.sato, name: NAME.sato, hop: 0, degree: 0, interfaces: [] }],
};

function summaryRow(): HTMLElement | null {
  return graphPane().querySelector<HTMLElement>('.graph-summary-row');
}

function visibleEmpty(): HTMLElement | null {
  return graphPane().querySelector<HTMLElement>('.graph-summary__empty');
}

function messageEmpty(): HTMLElement | null {
  return graphPane().querySelector<HTMLElement>('.graph-message[role="status"] .graph-message__empty');
}

function summaryPairs(): [string, string][] {
  const dl = graphPane().querySelector('dl.graph-summary');
  if (!dl) return [];
  return [...dl.querySelectorAll('dt')].map((dt) => [text(dt), text(dt.nextElementSibling)]);
}

const ZERO = [
  ['1次', '0人'],
  ['2次', '0人'],
  ['3次', '0人'],
  ['合計', '0人'],
];

/** 見た目だけ隠す定型（.visually-hidden と同じ: position: absolute と clip-path）を持つ規則か */
function isHidingRule(decls: Map<string, string>): boolean {
  return decls.get('position') === 'absolute' && (decls.get('clip-path') ?? decls.get('clip') ?? '') !== '';
}

/**
 * 要素が見た目だけ隠されているか: visually-hidden のクラスを持つか、`[data-empty` を含み、その要素のクラスで終わる
 * セレクタの規則（スマホに効く所）が隠す定型を持つか（mobile.md §17.3 のどちらの作りでもよい）
 */
function looksVisuallyHidden(el: Element): boolean {
  if (el.classList.contains('visually-hidden')) return true;
  const classes = [...el.classList];
  return allCssRules().some(
    (r) =>
      (r.media === null || /max-width:\s*1023px/.test(r.media)) &&
      r.selectors.some((s) => s.includes('[data-empty') && classes.some((c) => s.endsWith(`.${c}`))) &&
      isHidingRule(r.decls),
  );
}

/** 読み上げの木で見つかる（aria-hidden の中でない）、文がちょうど wanted のいちばん内側の要素の数 */
function readableCount(wanted: string): number {
  const all = [...graphPane().querySelectorAll<HTMLElement>('*')].filter((el) => text(el) === wanted);
  const leaves = all.filter((el) => ![...el.children].some((c) => text(c) === wanted));
  return leaves.filter((el) => el.closest('[aria-hidden="true"]') === null).length;
}

/** スマホで、空の時の形（まとめの代わりに見える空の文）になっていることを確かめる */
function expectEmptyForm(wanted: string) {
  const row = summaryRow();
  expect(row, 'まとめの行').not.toBeNull();
  expect(row!.getAttribute('data-empty')).toBe('true');
  const shown = visibleEmpty();
  expect(shown, '見える空の文 .graph-summary__empty').not.toBeNull();
  expect(text(shown)).toBe(wanted);
  expect(shown!.getAttribute('aria-hidden')).toBe('true');
  // 見出しと人数は DOM に残し（summaryPairs が読める）、見た目だけ隠す
  const title = row!.querySelector('.graph-summary__title');
  const dl = row!.querySelector('dl.graph-summary');
  expect(title, '見出しを DOM に残す').not.toBeNull();
  expect(dl, '人数を DOM に残す').not.toBeNull();
  expect(summaryPairs()).toEqual(ZERO);
  expect(looksVisuallyHidden(title!), '見出しを見た目だけ隠す').toBe(true);
  expect(looksVisuallyHidden(dl!), '人数を見た目だけ隠す').toBe(true);
  // 帯の中の読み上げの文は同じ文で、見た目だけ隠す
  const spoken = messageEmpty();
  expect(spoken, '.graph-message の中の空の文').not.toBeNull();
  expect(text(spoken)).toBe(wanted);
  expect(spoken!.classList.contains('visually-hidden'), '帯の中の空の文を見た目だけ隠す').toBe(true);
  // 読み上げの木では1回だけ見つかる（T7-5-05）
  expect(readableCount(wanted)).toBe(1);
}

/** まとめが今までどおり見える形（空の文に替えていない） */
function expectSummaryForm() {
  const row = summaryRow();
  expect(row).not.toBeNull();
  expect(row!.hasAttribute('data-empty'), 'data-empty が残っている').toBe(false);
  expect(visibleEmpty(), '見える空の文が残っている').toBeNull();
  expect(row!.querySelector('.graph-summary__title')!.classList.contains('visually-hidden')).toBe(false);
  expect(row!.querySelector('dl.graph-summary')!.classList.contains('visually-hidden')).toBe(false);
}

async function tapNode(id: string) {
  act(() => {
    latestCy().$id(id).emit('tap');
  });
}

describe('スマホでつながりが無い時は、まとめの代わりに空の文（T7-5-07・T7-5-05。mobile.md §17）', () => {
  beforeEach(() => stubMatchMedia(false));

  it('T7-5: 自分が中心で空の時、まとめの行に data-empty="true"、見える文「あなたには、まだつながりがありません」（aria-hidden）、見出しと人数は DOM に残して見た目だけ隠す。帯の中の文は見た目だけ隠し、読み上げでは1回だけ（T7-5-07・T7-5-05）', async () => {
    const api = installLoggedIn();
    api.on(PATH.network('self'), json(200, NETWORK_SELF_EMPTY));
    await openMain();
    await waitFor(() => expect(personNodes(latestCy()).map((n) => n.id())).toEqual([ID.self]));
    await waitFor(() => expect(visibleEmpty()).not.toBeNull());
    expectEmptyForm(SELF_EMPTY_TEXT);
  });

  it('T7-5: つながりのある図ではまとめが今までどおり見える（data-empty も見える空の文も無い。帯の中に空の文も無い）（T7-5-07）', async () => {
    installLoggedIn();
    await openMain();
    await waitFor(() => expect(summaryPairs()).toEqual(expect.arrayContaining([['合計', '4人']])));
    expectSummaryForm();
    expect(messageEmpty()).toBeNull();
  });

  it('T7-5: つながりのある図 → 空の人を中心にする → 自分に戻す、で、空の形とまとめの形がそれぞれに切り替わる。ほかの人が中心の文は「〇〇さんには、まだつながりがありません」で、中心の切り替えの読み上げの文も続く（T7-5-07・T7-5-05）', async () => {
    const api = installLoggedIn();
    api.on(PATH.network('sato'), json(200, NETWORK_SATO_EMPTY));
    await openMain();
    await waitFor(() => expect(summaryPairs()).toEqual(expect.arrayContaining([['合計', '4人']])));
    expectSummaryForm();
    await tapNode(ID.sato);
    await findDetailName('sato');
    fireEvent.click(await within(detailPane()).findByRole('button', { name: 'この人のつながりを見る' }));
    await waitForCenter('sato');
    await waitFor(() => expect(visibleEmpty()).not.toBeNull());
    expectEmptyForm(SATO_EMPTY_TEXT);
    // 中心の切り替えの後の読み上げ文（graph.md §6）も今どおり .graph-message にある
    const status = graphPane().querySelector('.graph-message[role="status"]');
    expect(text(status)).toContain(`${NAME.sato}さんを中心にした図を表示しました`);
    fireEvent.click(within(graphPane()).getByRole('button', { name: '自分を中心に戻す' }));
    await waitForCenter('self');
    await waitFor(() => expect(summaryPairs()).toEqual(expect.arrayContaining([['合計', '4人']])));
    expectSummaryForm();
    expect(messageEmpty()).toBeNull();
    expect(api.callsOf(PATH.network('self')).length).toBeGreaterThanOrEqual(2);
  });

  it('T7-5: 読み込み中は今どおり見出しと「人数を読み込み中…」で、見える空の文は出さない（T7-5-07）', async () => {
    const api = installLoggedIn();
    const gate = deferred();
    api.on(PATH.network('self'), () => gate.promise);
    render(createElement(App));
    await waitForScreen('main');
    await waitForCenter('self');
    expect(text(summaryRow())).toContain('人数を読み込み中…');
    expect(summaryRow()!.hasAttribute('data-empty')).toBe(false);
    expect(visibleEmpty()).toBeNull();
    await act(async () => {
      gate.resolve(json(200, NETWORK_SELF_EMPTY));
    });
    await waitFor(() => expect(visibleEmpty()).not.toBeNull());
    expectEmptyForm(SELF_EMPTY_TEXT);
  });

  it('T7-5: エラーの時は今どおりまとめの行を出さず、見える空の文も出さない（T7-5-07）', async () => {
    const api = installLoggedIn();
    api.on(PATH.network('self'), ERR.internal());
    await openMain();
    await waitFor(() => expect(graphPane().querySelector('.button-retry')).not.toBeNull());
    expect(summaryRow()).toBeNull();
    expect(visibleEmpty()).toBeNull();
  });

  // テスト設計レビューの要修正3: 空の図から中心を替えた時の、読み込み中・エラーへの移り変わり（前の図の空の形を引きずらない）
  /** つながりのある自分の図 → 佐藤（つながりの無い図）を中心にして、空の形になるまで進める */
  async function openSatoEmpty() {
    const api = installLoggedIn();
    api.on(PATH.network('sato'), json(200, NETWORK_SATO_EMPTY));
    await openMain();
    await waitFor(() => expect(summaryPairs()).toEqual(expect.arrayContaining([['合計', '4人']])));
    await tapNode(ID.sato);
    await findDetailName('sato');
    fireEvent.click(await within(detailPane()).findByRole('button', { name: 'この人のつながりを見る' }));
    await waitForCenter('sato');
    await waitFor(() => expect(visibleEmpty()).not.toBeNull());
    expectEmptyForm(SATO_EMPTY_TEXT);
    return api;
  }

  it('T7-5: 空の図（佐藤が中心）から「自分を中心に戻す」で取り直す間は、今どおり「人数を読み込み中…」で、data-empty も見える空の文も無く、前の中心の空の文を見せない。応答が来たらまとめの形になる（T7-5-07）', async () => {
    const api = await openSatoEmpty();
    const gate = deferred();
    api.on(PATH.network('self'), () => gate.promise);
    fireEvent.click(within(graphPane()).getByRole('button', { name: '自分を中心に戻す' }));
    await waitForCenter('self');
    await waitFor(() => expect(text(summaryRow())).toContain('人数を読み込み中…'));
    expect(summaryRow()!.hasAttribute('data-empty'), '読み込み中に data-empty が残っている').toBe(false);
    expect(visibleEmpty(), '読み込み中に見える空の文が残っている').toBeNull();
    expect(text(summaryRow())).not.toContain(SATO_EMPTY_TEXT);
    expect(summaryRow()!.querySelector('.graph-summary__title')!.classList.contains('visually-hidden')).toBe(false);
    await act(async () => {
      gate.resolve(json(200, NETWORK_SELF));
    });
    await waitFor(() => expect(summaryPairs()).toEqual(expect.arrayContaining([['合計', '4人']])));
    expectSummaryForm();
    expect(messageEmpty()).toBeNull();
  });

  it('T7-5: 空の図（佐藤が中心）から「自分を中心に戻す」の取り直しがエラーになった時は、今どおりまとめの行を出さず、見える空の文も残さない（T7-5-07）', async () => {
    const api = await openSatoEmpty();
    api.on(PATH.network('self'), ERR.internal());
    fireEvent.click(within(graphPane()).getByRole('button', { name: '自分を中心に戻す' }));
    await waitForCenter('self');
    await waitFor(() => expect(graphPane().querySelector('.button-retry')).not.toBeNull());
    expect(summaryRow()).toBeNull();
    expect(visibleEmpty()).toBeNull();
    expect(text(graphPane())).not.toContain(SATO_EMPTY_TEXT);
  });
});

describe('PC は今のまま（T7-5-07・T7-0-03）', () => {
  beforeEach(() => stubMatchMedia(true));

  it('T7-5: PC で空の時は、まとめ「1次 0人 … 合計 0人」が見え（data-empty なし・見える空の文なし）、帯の中の空の文は見た目を隠さない（T7-5-07）', async () => {
    const api = installLoggedIn();
    api.on(PATH.network('self'), json(200, NETWORK_SELF_EMPTY));
    await openMain();
    await waitFor(() => expect(messageEmpty()).not.toBeNull());
    expect(summaryPairs()).toEqual(ZERO);
    expectSummaryForm();
    expect(text(messageEmpty())).toBe(SELF_EMPTY_TEXT);
    expect(messageEmpty()!.classList.contains('visually-hidden')).toBe(false);
    expect(readableCount(SELF_EMPTY_TEXT)).toBe(1);
  });
});

describe('見える空の文の CSS（mobile.md §17.3・§17.8。jsdom は CSS を当てないので規則の文字で確かめる）', () => {
  it('T7-5: .graph-summary__empty は色 --color-text-sub・行の高さ --line-height-body・長い名前は overflow-wrap: anywhere。文字の大きさは書かない（行の --font-size-sm を受け継ぐ）。行を切る指定（-webkit-line-clamp・text-overflow）を使わない（T7-5-02 の全文が見える）', () => {
    expect(cssValueOf('.graph-summary__empty', 'color', 'mobile')).toBe('var(--color-text-sub)');
    expect(cssValueOf('.graph-summary__empty', 'line-height', 'mobile')).toBe('var(--line-height-body)');
    expect(cssValueOf('.graph-summary__empty', 'overflow-wrap', 'mobile')).toBe('anywhere');
    const rules = allCssRules().filter((r) => r.selectors.some((s) => s.endsWith('.graph-summary__empty')));
    expect(rules.length, '.graph-summary__empty の規則').toBeGreaterThan(0);
    for (const r of rules) {
      for (const prop of ['font-size', '-webkit-line-clamp', 'text-overflow', 'line-clamp'])
        expect(r.decls.has(prop), `${r.selectors.join(', ')} に ${prop}`).toBe(false);
    }
  });
});
