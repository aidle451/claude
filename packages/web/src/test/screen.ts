// 画面のテストの共通の操作（画面仕様 docs/design/ui/ の要素・文言に合わせる）
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { computeAccessibleName } from 'dom-accessibility-api';
import { createElement } from 'react';
import { expect } from 'vitest';
import App from '../App';
import { NAME, type Who } from './fixtures';

/** 最上位の data-screen の値（app-shell.md §1） */
export function currentScreen(): string | null {
  return document.querySelector('[data-screen]')?.getAttribute('data-screen') ?? null;
}

export async function waitForScreen(name: 'boot' | 'boot-error' | 'login' | 'main') {
  await waitFor(() => expect(currentScreen()).toBe(name));
}

/** ログイン画面の見出し */
export const LOGIN_TITLE = 'デモユーザーを選んでログイン';

/** 中心の見出しの文言（graph.md §2.1） */
export function centerTitle(who: Who): string {
  return who === 'self' ? `中心: ${NAME.self}（あなた）` : `中心: ${NAME[who]}さん`;
}

/** グラフのペイン（graph.md §1.3） */
export function graphPane(): HTMLElement {
  const el = document.querySelector<HTMLElement>('.graph-pane');
  if (!el) throw new Error('.graph-pane がありません');
  return el;
}

/** 詳細のペイン（detail-pane.md §2.1） */
export function detailPane(): HTMLElement {
  const el = document.querySelector<HTMLElement>('#detail');
  if (!el) throw new Error('#detail がありません');
  return el;
}

/** グラフの場所の状態表示 .status（graph.md §2.3） */
export function graphStatus(): HTMLElement {
  const el = graphPane().querySelector<HTMLElement>('.graph-state .status');
  if (!el) throw new Error('.graph-state .status がありません');
  return el;
}

/** 詳細ペインの状態表示 .status */
export function detailStatus(): HTMLElement {
  const el = detailPane().querySelector<HTMLElement>('.status');
  if (!el) throw new Error('詳細の .status がありません');
  return el;
}

/**
 * 「図の人を一覧で選ぶ」（graph.md §2.6）。
 * Sprint 4 で一覧はグラフのペインから左のペイン「探す・一覧」へ移る（graph.md §9.1・search.md §1.1。FB3-2）ので、
 * 置き場所によらず文書の中から探す（読み替え。sprint-4.md の読み替えの表「図の一覧は PC で左のペイン」）
 */
export function peopleList(): HTMLDetailsElement {
  const el = document.querySelector<HTMLDetailsElement>('details.graph-people');
  if (!el) throw new Error('details.graph-people がありません');
  return el;
}

/** 一覧の行のボタン（読み上げ名は「名前 つながり N人」。自分は「名前（あなた）…」） */
export async function findPersonRow(who: Who): Promise<HTMLElement> {
  const list = peopleList();
  return within(list).findByRole('button', { name: new RegExp(`^${NAME[who]}`), hidden: true });
}

/** 一覧を開いて人を選ぶ（キャンバスを使わない選び方。S1-3-25） */
export async function selectFromList(who: Who) {
  const list = peopleList();
  if (!list.open) {
    const sum = list.querySelector('summary');
    if (sum) fireEvent.click(sum);
    // jsdom の <details> が summary の click で開かない場合に備え、属性でも開く
    if (!list.open) {
      act(() => {
        list.open = true;
        list.dispatchEvent(new Event('toggle'));
      });
    }
  }
  const row = await findPersonRow(who);
  fireEvent.click(row);
}

/** 詳細の名前の見出し（h3）が出るまで待つ */
export async function findDetailName(who: Who): Promise<HTMLElement> {
  return within(detailPane()).findByRole('heading', { level: 3, name: new RegExp(NAME[who]) });
}

/** 中心の見出し（h2#graph-center-title）が指定の文言になるまで待つ */
export async function waitForCenter(who: Who) {
  await waitFor(() => {
    const h = document.getElementById('graph-center-title');
    expect(h?.textContent?.replace(/\s+/g, ' ').trim()).toBe(centerTitle(who));
  });
}

/**
 * アプリを描画し、主画面で自分が中心の図になるまで待つ（偽の API は先に入れておく）。
 * Sprint 2 サイクル2 で、7つの画面のテストに同じ中身で書かれていたローカルの関数をまとめた（改善候補「テストのローカル関数の同じ名前」）
 */
export async function openMain() {
  render(createElement(App));
  await waitForScreen('main');
  await waitForCenter('self');
}

/** 詳細を開いてから「この人のつながりを見る」で中心を変える（Sprint 2 サイクル2 で App.graph.test.tsx から移した） */
export async function centerOn(who: 'sato' | 'kimura') {
  await selectFromList(who);
  await findDetailName(who);
  fireEvent.click(await within(detailPane()).findByRole('button', { name: 'この人のつながりを見る' }));
  await waitForCenter(who);
}

/** 文字の空白をまとめる */
export function text(el: Element | null | undefined): string {
  return (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

/**
 * 読み上げの名前（getByRole の name と同じ計算。aria-label が文字に勝ち、aria-hidden の中は数えない）。
 * 文字（textContent）で見ると、名前の元が aria-label と隠した文の2つあっても気づけないので、名前で見る（Sprint 5 C2。動作確認 C1 の L1）
 */
export function accessibleName(el: Element): string {
  return computeAccessibleName(el);
}

export { screen, within };
