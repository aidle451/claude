// Sprint 3 の画面のテストの共通の操作（画面仕様 connections.md・notifications.md §8・detail-pane.md §9・peer-group.md §7）
import { fireEvent, waitFor, within } from '@testing-library/react';
import { expect } from 'vitest';
import { detailPane, graphPane, text } from './screen';

/** 詳細のペインの「つながる」の欄（section.connect。connections.md §2・§3） */
export function connectSection(): HTMLElement | null {
  return detailPane().querySelector<HTMLElement>('section.connect');
}

export function mustConnectSection(): HTMLElement {
  const el = connectSection();
  if (!el) throw new Error('section.connect（「つながる」の欄）がありません');
  return el;
}

/** 欄のエラー（.connect__alert[role=alert]）の文字 */
export function connectAlertText(): string {
  return text(mustConnectSection().querySelector('.connect__alert'));
}

/** 欄の結果の文（.connect__result） */
export function connectResult(): HTMLElement {
  const el = mustConnectSection().querySelector<HTMLElement>('.connect__result');
  if (!el) throw new Error('.connect__result（結果の文）がありません');
  return el;
}

/** 欄の状態の文（.connect__state）。無ければ空文字 */
export function connectStateText(): string {
  return text(connectSection()?.querySelector('.connect__state'));
}

/** 欄の中のボタン（名前で探す。無ければ null） */
export function connectButton(name: string | RegExp): HTMLElement | null {
  const sec = connectSection();
  if (!sec) return null;
  return within(sec).queryByRole('button', { name });
}

export async function findConnectButton(name: string | RegExp): Promise<HTMLElement> {
  const sec = await waitFor(() => mustConnectSection());
  return within(sec).findByRole('button', { name });
}

/** 「つながりを申請する」を押してメッセージの欄を出す */
export async function openRequestForm(): Promise<HTMLTextAreaElement> {
  fireEvent.click(await findConnectButton('つながりを申請する'));
  return (await within(mustConnectSection()).findByLabelText(/^メッセージ/)) as HTMLTextAreaElement;
}

/** 「接続の申請」の一覧の項目（li.request-card。connections.md §6） */
export function requestCards(): HTMLElement[] {
  return [...detailPane().querySelectorAll<HTMLElement>('ul.request-list li.request-card')];
}

/** 「接続の申請」の見出し（h4）の文字 */
export function requestListHeading(): string {
  const h = [...detailPane().querySelectorAll('h4')].find((x) => text(x).startsWith('接続の申請'));
  return text(h);
}

/** お知らせの項目を id で探す（li.notice の見出しの行の aria-controls が notice-<id>-body） */
export function noticeById(id: string): HTMLElement {
  const toggle = detailPane().querySelector<HTMLElement>(`button.notice__toggle[aria-controls="notice-${id}-body"]`);
  const li = toggle?.closest<HTMLElement>('li.notice');
  if (!li) throw new Error(`お知らせ ${id} の項目（li.notice と button.notice__toggle）がありません`);
  return li;
}

export async function findNotice(id: string): Promise<HTMLElement> {
  return waitFor(() => noticeById(id));
}

/** お知らせの見出しの行（開閉のボタン） */
export function noticeToggle(li: HTMLElement): HTMLElement {
  const el = li.querySelector<HTMLElement>('button.notice__toggle');
  if (!el) throw new Error('button.notice__toggle がありません');
  return el;
}

/** お知らせの開いた中身（div.notice__body）。閉じている時は hidden */
export function noticeBody(li: HTMLElement): HTMLElement {
  const el = li.querySelector<HTMLElement>('.notice__body');
  if (!el) throw new Error('.notice__body がありません');
  return el;
}

/** 未読の見た目か（data-unread="true" と「未読」の印） */
export function looksUnread(li: HTMLElement): boolean {
  return li.getAttribute('data-unread') === 'true' && text(noticeToggle(li)).includes('未読');
}

/** 選択中の行の全文（graph.md §2.4・§8.6。注目の説明 .graph-selection__hint を含む） */
export function selectionFullText(): string {
  return text(graphPane().querySelector('.graph-selection'));
}

/** 選択中の行のうち、注目の説明を除いた所（Sprint 1・2 の selectionLine の文） */
export function selectionMainText(): string {
  const el = graphPane().querySelector('.graph-selection');
  if (!el) return '';
  const copy = el.cloneNode(true) as HTMLElement;
  copy.querySelectorAll('.graph-selection__hint').forEach((h) => h.remove());
  return text(copy);
}

/** 注目の説明（.graph-selection__hint）の文字。無ければ空文字 */
export function focusHintText(): string {
  return text(graphPane().querySelector('.graph-selection .graph-selection__hint'));
}

export function expectFocusOn(el: Element | null) {
  expect(document.activeElement).toBe(el);
}
