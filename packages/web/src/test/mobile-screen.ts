// Sprint 5 のスマホの画面（下のタブ・詳細シート・自分のパネル）のテストの共通の操作
// 画面仕様: docs/design/ui/mobile.md（§1.2 の文書の構造、§3 の下のタブ、§5 の詳細シート、§8 の自分のタブ）
// 要素は役割と見える名前、または仕様に書かれたクラス・属性（nav[aria-label="画面の切り替え"]・data-tab-panel・
// data-presentation・.sheet__size・.sheet__close・section.me-pane・.graph-legend-toggle・.search-jump）で探す
import { act, fireEvent, waitFor, within } from '@testing-library/react';
import { expect } from 'vitest';
import { accessibleName, detailPane, graphPane, text } from './screen';

export type TabName = 'つながり' | '探す・一覧' | 'お知らせ' | '自分';
export const TAB_ORDER: TabName[] = ['つながり', '探す・一覧', 'お知らせ', '自分'];

/** 下のタブの nav（無ければ null。PC では描かない。mobile.md §12） */
export function queryBottomTabs(): HTMLElement | null {
  return document.querySelector<HTMLElement>('nav[aria-label="画面の切り替え"]');
}

export function bottomTabs(): HTMLElement {
  const el = queryBottomTabs();
  if (!el) throw new Error('nav[aria-label="画面の切り替え"]（下のタブ）がありません');
  return el;
}

/** 下のタブのボタン（名前は文言で始まる。「お知らせ（未読 3件）」も「お知らせ」で探せる） */
export function tabButton(name: TabName): HTMLButtonElement {
  const buttons = [...bottomTabs().querySelectorAll<HTMLButtonElement>('button')];
  const hit = buttons.find((b) => tabText(b).startsWith(name));
  if (!hit) throw new Error(`下のタブ「${name}」がありません（あるもの: ${buttons.map(tabText).join(' / ')}）`);
  return hit;
}

/**
 * タブのボタンの読み上げの名前（件数のバッジは aria-hidden なので入らない）。
 * 以前は文字（textContent）で見ていたが、「お知らせ」は名前を aria-label で決めるので名前で見る（Sprint 5 C2。総合レビュー C1 §6 の 7）
 */
export function tabText(button: Element): string {
  return accessibleName(button);
}

/** 今のタブ（aria-current="page" のボタンの文言の先頭） */
export function currentTab(): TabName | null {
  const cur = bottomTabs().querySelector('button[aria-current="page"]');
  if (!cur) return null;
  return TAB_ORDER.find((t) => tabText(cur).startsWith(t)) ?? null;
}

export async function waitForTab(name: TabName) {
  await waitFor(() => expect(currentTab()).toBe(name));
}

/** 下のタブを押す */
export function clickTab(name: TabName) {
  fireEvent.click(tabButton(name));
}

/** 下のタブの「お知らせ」を押して、お知らせの表示になるまで待つ（ヘッダーの openNotices のスマホ版） */
export async function openNoticesTab() {
  clickTab('お知らせ');
  await waitForTab('お知らせ');
  await waitFor(() => expect(text(document.getElementById('detail-title'))).toBe('お知らせ'));
}

/** 本文の中のパネル（mobile.md §1.2 の data-tab-panel） */
export function tabPanel(name: 'search' | 'graph' | 'me'): HTMLElement {
  const el = document.querySelector<HTMLElement>(`[data-tab-panel="${name}"]`);
  if (!el) throw new Error(`[data-tab-panel="${name}"] がありません`);
  return el;
}

/** 自分のパネル（section.me-pane。mobile.md §8） */
export function queryMePane(): HTMLElement | null {
  return document.querySelector<HTMLElement>('section.me-pane');
}

export function mePane(): HTMLElement {
  const el = queryMePane();
  if (!el) throw new Error('section.me-pane（自分のパネル）がありません');
  return el;
}

/** 「自分」のタブに替え、パネルのボタンを押す */
export async function clickInMe(name: '自分の詳細を見る' | 'ピアグループを作る' | 'ログアウト') {
  if (currentTab() !== '自分') {
    clickTab('自分');
    await waitForTab('自分');
  }
  fireEvent.click(within(mePane()).getByRole('button', { name }));
}

/** 「自分」のタブから「ピアグループを作る」を押して、作るの表示になるまで待つ（ヘッダーの openCreate のスマホ版） */
export async function openCreateFromMe() {
  await clickInMe('ピアグループを作る');
  await waitFor(() => expect(text(document.getElementById('detail-title'))).toBe('ピアグループを作る'));
}

/** inert が付いているか（jsdom は inert を読み上げの木から外さないことがあるので属性で確かめる。mobile.md §14） */
export function isInert(el: Element): boolean {
  return el.hasAttribute('inert');
}

/** 詳細の見せ方（data-presentation。sheet・panel、無ければ null） */
export function presentation(): string | null {
  return detailPane().getAttribute('data-presentation');
}

/**
 * 詳細シートが開いているか（つながりのタブで、data-presentation="sheet" かつ hidden でない。mobile.md §3.3 の表）。
 * 開いている間は高さの印 data-sheet（low・high）も付く（mobile.md §5.2）
 */
export function isSheetOpen(): boolean {
  const el = document.querySelector<HTMLElement>('#detail');
  if (!el) return false;
  return (
    el.getAttribute('data-presentation') === 'sheet' && !el.hidden && !isInert(el) && el.hasAttribute('data-sheet')
  );
}

/** 詳細の高さの印（mobile.md §5.2 の data-sheet。シートの見せ方の間だけ low・high。それ以外は null） */
export function sheetMark(): string | null {
  return document.querySelector('#detail')?.getAttribute('data-sheet') ?? null;
}

export async function waitForSheet(open: boolean) {
  await waitFor(() => expect(isSheetOpen()).toBe(open));
}

/** シートの帯の「広げる」「縮める」（無ければ null。中身が収まる低いシートでは出ない。mobile.md §5.2） */
export function sheetSizeButton(): HTMLButtonElement | null {
  return document.querySelector<HTMLButtonElement>('#detail .sheet__size');
}

/** シートの帯の「閉じる（詳細）」 */
export function sheetCloseButton(): HTMLButtonElement {
  const el = document.querySelector<HTMLButtonElement>('#detail .sheet__close');
  if (!el) throw new Error('#detail .sheet__close（閉じる（詳細））がありません');
  return el;
}

/**
 * シートの高さ（mobile.md §5.2 の高さの印 data-sheet で読む。テスト設計 C1 の疑問 2 の回答で印が足された）。
 * 印が無い・low・high 以外なら null。帯のボタンがある時は、その文言（低い＝「広げる」、広い＝「縮める」）が印と合うことも確かめる
 */
export function sheetSize(): 'low' | 'high' | null {
  const mark = sheetMark();
  const size = mark === 'low' || mark === 'high' ? mark : null;
  const button = sheetSizeButton();
  if (size !== null && button !== null) {
    const expected = size === 'high' ? '縮める' : '広げる';
    if (text(button) !== expected)
      throw new Error(`高さの印 data-sheet="${size}" と帯のボタンの文言「${text(button)}」が合いません`);
  }
  return size;
}

/** 選択中の行の「詳細を開く」（無ければ null。mobile.md §4.3） */
export function queryOpenDetailButton(): HTMLButtonElement | null {
  const row = graphPane().querySelector('.graph-selection');
  if (!row) return null;
  return (
    [...row.querySelectorAll<HTMLButtonElement>('button')].find((b) => text(b) === '詳細を開く') ??
    [...graphPane().querySelectorAll<HTMLButtonElement>('button')].find((b) => text(b) === '詳細を開く') ??
    null
  );
}

/** 「図の見方」の折りたたみ（.graph-legend-toggle。無ければ null） */
export function queryLegendToggle(): HTMLDetailsElement | null {
  return document.querySelector<HTMLDetailsElement>('details.graph-legend-toggle');
}

/** 中身の入れ物（.detail-pane__body）の大きさを差し替えて「収まらない」形にする（mobile.md §5.2・§14。jsdom では測れない） */
export function makeSheetBodyOverflow(over: boolean, restore: { list: (() => void)[] }) {
  const sh = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollHeight');
  const ch = Object.getOwnPropertyDescriptor(Element.prototype, 'clientHeight');
  const isBody = (el: Element) => el.classList.contains('detail-pane__body');
  Object.defineProperty(Element.prototype, 'scrollHeight', {
    configurable: true,
    get(this: Element) {
      if (isBody(this)) return over ? 900 : 200;
      return sh?.get ? (sh.get.call(this) as number) : 0;
    },
  });
  Object.defineProperty(Element.prototype, 'clientHeight', {
    configurable: true,
    get(this: Element) {
      if (isBody(this)) return 300;
      return ch?.get ? (ch.get.call(this) as number) : 0;
    },
  });
  restore.list.push(() => {
    if (sh) Object.defineProperty(Element.prototype, 'scrollHeight', sh);
    if (ch) Object.defineProperty(Element.prototype, 'clientHeight', ch);
  });
}

/** 大きさの変化を知らせる ResizeObserver を、今あるものすべてに出す（中身の高さを測り直させる） */
export function notifyResize() {
  act(() => {
    window.dispatchEvent(new Event('resize'));
  });
}

/** ページを送る呼び出し（scrollIntoView・window.scrollTo）を記録する。jsdom に無い scrollIntoView も置く */
export function recordPageScroll(): { calls: string[]; restore: () => void } {
  const calls: string[] = [];
  const hadInto = Object.prototype.hasOwnProperty.call(Element.prototype, 'scrollIntoView');
  const prevInto = (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  Object.defineProperty(Element.prototype, 'scrollIntoView', {
    configurable: true,
    writable: true,
    value: function scrollIntoView(this: Element) {
      calls.push(`scrollIntoView:${this.id || this.className}`);
    },
  });
  const prevTo = window.scrollTo;
  window.scrollTo = ((..._args: unknown[]) => {
    calls.push('window.scrollTo');
  }) as typeof window.scrollTo;
  return {
    calls,
    restore() {
      if (hadInto)
        Object.defineProperty(Element.prototype, 'scrollIntoView', {
          value: prevInto,
          configurable: true,
          writable: true,
        });
      else delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
      window.scrollTo = prevTo;
    },
  };
}

/** フォーカスしている要素の id か、ボタンなら文言 */
export function focusName(): string {
  const el = document.activeElement as HTMLElement | null;
  if (!el || el === document.body) return '(body)';
  if (el.id) return `#${el.id}`;
  return text(el);
}

export { detailPane, graphPane };
