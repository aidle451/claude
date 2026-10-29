// Sprint 2 の画面のテストの共通の操作（画面仕様 app-shell.md §5.1、peer-group.md、notifications.md、graph.md §2.3.2〜§2.6.1）
import { act, fireEvent, waitFor, within } from '@testing-library/react';
import { expect } from 'vitest';
import { detailPane, graphPane, peopleList, text } from './screen';

/** ヘッダー（app-shell.md §5） */
export function header(): HTMLElement {
  const el = document.querySelector<HTMLElement>('.app-header');
  if (!el) throw new Error('.app-header がありません');
  return el;
}

/** ヘッダーの件数のバッジの見える数字（無ければ null。サイクル2 で App.notifications.test.tsx から移した） */
export function badgeText(): string | null {
  const el = header().querySelector('.count-badge');
  return el ? text(el) : null;
}

/** ヘッダーの「お知らせ」のボタン（読み上げの名前は「お知らせ」または「お知らせ（未読 3件）」） */
export async function findNoticeButton(): Promise<HTMLElement> {
  return within(header()).findByRole('button', { name: /^お知らせ/ });
}

/** ヘッダーの「ピアグループを作る」のボタン */
export async function findCreateButton(): Promise<HTMLElement> {
  return within(header()).findByRole('button', { name: 'ピアグループを作る' });
}

/** 詳細のペインの見出し #detail-title の文字 */
export function detailTitleText(): string {
  return text(document.getElementById('detail-title'));
}

export async function waitForDetailTitle(title: string) {
  await waitFor(() => expect(detailTitleText()).toBe(title));
}

/** ヘッダーの「ピアグループを作る」を押して、作るの表示になるまで待つ */
export async function openCreate() {
  fireEvent.click(await findCreateButton());
  await waitForDetailTitle('ピアグループを作る');
}

/** ヘッダーの「お知らせ」を押して、お知らせの表示になるまで待つ */
export async function openNotices() {
  fireEvent.click(await findNoticeButton());
  await waitForDetailTitle('お知らせ');
}

/** 作るの表示の名前・目的の入力欄（peer-group.md §2.3） */
export function nameInput(): HTMLInputElement {
  return within(detailPane()).getByLabelText(/^名前/) as HTMLInputElement;
}

export function purposeInput(): HTMLTextAreaElement {
  return within(detailPane()).getByLabelText(/^目的・志/) as HTMLTextAreaElement;
}

/** インターフェースのチェックボックス（読み上げの名前はインターフェースの名前） */
export async function findInterfaceBox(name: string): Promise<HTMLInputElement> {
  return (await within(detailPane()).findByRole('checkbox', { name })) as HTMLInputElement;
}

export function submitButton(): HTMLElement {
  return within(detailPane()).getByRole('button', { name: /^(作る|作っています…)$/ });
}

/** 入力欄の値を変える（React の onChange を起こす） */
export function setValue(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  fireEvent.change(el, { target: { value } });
}

/** 詳細のペインの中の role="alert" の文字をすべてつなげたもの */
export function alertsText(): string {
  return [...detailPane().querySelectorAll('[role="alert"]')].map((el) => text(el)).join(' / ');
}

/** 「図の人を一覧で選ぶ」を開く */
export function openPeopleList() {
  const list = peopleList();
  if (!list.open) {
    const sum = list.querySelector('summary');
    if (sum) fireEvent.click(sum);
    if (!list.open) {
      act(() => {
        list.open = true;
        list.dispatchEvent(new Event('toggle'));
      });
    }
  }
  return list;
}

/** 一覧のピアグループの行（読み上げ名は「防災テックの会 ピアグループ・メンバー 2人」） */
export async function findGroupRow(name: string): Promise<HTMLElement> {
  const list = openPeopleList();
  return within(list).findByRole('button', { name: new RegExp(`^${name}.*ピアグループ`), hidden: true });
}

/** 一覧でピアグループを選ぶ */
export async function selectGroupFromList(name: string) {
  fireEvent.click(await findGroupRow(name));
}

/** 詳細のペインの名前の見出し（h3） */
export async function findDetailHeading(name: string): Promise<HTMLElement> {
  return within(detailPane()).findByRole('heading', { level: 3, name: new RegExp(name) });
}

/**
 * 選択中の行（graph.md §2.4）のうち、Sprint 1・2 の selectionLine の文の所。
 * Sprint 3 で行の後ろに注目の説明（.graph-selection__hint。graph.md §8.6）が付くので、その部分を除いて返す（読み替え。説明の全文は
 * connect-screen.ts の selectionFullText と App.graph-s3.test.tsx の UR3-1-24 で確かめる）
 */
export function selectionLineText(): string {
  const el = graphPane().querySelector('.graph-selection');
  if (!el) return '';
  const copy = el.cloneNode(true) as HTMLElement;
  copy.querySelectorAll('.graph-selection__hint').forEach((h) => h.remove());
  return text(copy);
}

/** 「仲間を誘う」の <details>（peer-group.md §3.3・§4） */
export function inviteDetails(): HTMLDetailsElement | null {
  return detailPane().querySelector<HTMLDetailsElement>('details.invite');
}

/** 「仲間を誘う」を開く */
export function openInvite(): HTMLDetailsElement {
  const d = inviteDetails();
  if (!d) throw new Error('details.invite がありません');
  if (!d.open) {
    const sum = d.querySelector('summary');
    if (sum) fireEvent.click(sum);
    if (!d.open) {
      act(() => {
        d.open = true;
        d.dispatchEvent(new Event('toggle'));
      });
    }
  }
  return d;
}

/** 誘える人の行（読み上げ名は「佐藤 花子 市民活動センター 誘う」） */
export async function findInviteRow(name: string): Promise<HTMLElement> {
  const d = inviteDetails();
  if (!d) throw new Error('details.invite がありません');
  return within(d).findByRole('button', { name: new RegExp(`^${name}`) });
}

/** お知らせの一覧の項目（li.notice） */
export function noticeItems(): HTMLElement[] {
  return [...detailPane().querySelectorAll<HTMLElement>('li.notice')];
}

/** 本文にグループの名前を含むお知らせの項目 */
export function noticeOf(groupName: string, kindLabel?: string): HTMLElement {
  const found = noticeItems().filter(
    (li) => text(li).includes(`「${groupName}」`) && (kindLabel === undefined || text(li).includes(kindLabel)),
  );
  if (found.length !== 1) throw new Error(`「${groupName}」のお知らせが ${found.length} 件`);
  return found[0]!;
}

/** 2つの要求の間に React の更新を流す */
export async function settle(ms = 30) {
  await act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
}
