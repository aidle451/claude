// 見出しへフォーカスを移す時の画面の送り方のテスト（Sprint 2 サイクル2。動作確認 C1 の軽微3・参考6）
// 受入条件: PG-3-31（手動。スマホでの見出しの送り位置）の自動で確かめられる部分。位置そのもの（上から 40px 以内）は jsdom で測れないので手動の確認で行う
// 画面仕様: docs/design/ui/detail-pane.md §0.1・§8（スマホの配置では scrollIntoView({ block: 'start' }) の後に focus({ preventScroll: true })。PC は今のまま）、
// peer-group.md §4.5（作った直後は <summary> を scrollIntoView({ block: 'center' }) の後に focus({ preventScroll: true })。PC・スマホとも）
// jsdom には scrollIntoView が無いので、テストの中で記録する関数を置き、呼ばれた順・要素・引数を確かめる（detail-pane.md §0.1「確かめ方」）
import { cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ERR, json, stubMatchMedia } from './test/fake-api';
import {
  DETAIL,
  GROUP_BOUSAI,
  GROUP_CREATED,
  GROUP_ID,
  GROUP_NAME,
  INTERFACE_CATALOG,
  NAME,
  NETWORK_SELF_WITH_CREATED,
  PATH,
  PATH2,
  createdNotice,
  installLoggedIn,
  installLoggedInWithGroups,
  noticeList,
} from './test/fixtures';
import { resetCreated } from './test/cy-registry';
import {
  findDetailHeading,
  findInterfaceBox,
  inviteDetails,
  nameInput,
  openCreate,
  openNotices,
  noticeItems,
  noticeOf,
  purposeInput,
  selectGroupFromList,
  setValue,
  submitButton,
  waitForDetailTitle,
} from './test/groups-screen';
import { detailPane, findDetailName, openMain, selectFromList, text } from './test/screen';

vi.mock('./graph/createCy', async () => {
  const m = await import('./test/cy-registry');
  return { createCy: await m.loadFakeCreateCy() };
});

type CallRecord = { kind: 'scroll' | 'focus'; el: Element; arg: unknown; seq: number };
let records: CallRecord[] = [];
let seq = 0;
const originalFocus = HTMLElement.prototype.focus;

beforeEach(() => {
  resetCreated();
  records = [];
  seq = 0;
  // jsdom に無い scrollIntoView を、呼ばれた要素と引数を記録する関数として置く
  Object.defineProperty(Element.prototype, 'scrollIntoView', {
    configurable: true,
    writable: true,
    value: function scrollIntoView(this: Element, arg?: unknown) {
      records.push({ kind: 'scroll', el: this, arg, seq: (seq += 1) });
    },
  });
  // focus も記録してから本来の動きをする（フォーカスは実際に移る）
  HTMLElement.prototype.focus = function focus(this: HTMLElement, arg?: FocusOptions) {
    records.push({ kind: 'focus', el: this, arg, seq: (seq += 1) });
    originalFocus.call(this, arg);
  };
});

afterEach(() => {
  cleanup();
  HTMLElement.prototype.focus = originalFocus;
  delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function install() {
  const api = installLoggedIn();
  api.on(PATH2.interfaces, json(200, INTERFACE_CATALOG));
  api.on(PATH2.notifications, json(200, noticeList([])));
  api.on(PATH2.createGroup, json(201, GROUP_CREATED));
  return api;
}

function title(): HTMLElement {
  const el = document.getElementById('detail-title');
  if (!el) throw new Error('#detail-title がありません');
  return el;
}

/** 要素 el への最後の送り（scrollIntoView）と、その後の最初のフォーカスの記録 */
function lastScrollThenFocus(el: Element) {
  const scrolls = records.filter((r) => r.kind === 'scroll' && r.el === el);
  const scroll = scrolls.at(-1);
  const focus = records.find((r) => r.kind === 'focus' && r.el === el && (scroll === undefined || r.seq > scroll.seq));
  return { scroll, focus };
}

/** スマホの配置の決まり: 見出しを上端にそろえて送ってから、送らずにフォーカスする */
async function expectTitleScrolledThenFocused() {
  await waitFor(() => expect(document.activeElement).toBe(title()));
  const { scroll, focus } = lastScrollThenFocus(title());
  expect(scroll, '見出しへ送っていない（scrollIntoView が呼ばれていない）').toBeDefined();
  expect(scroll!.arg).toEqual(expect.objectContaining({ block: 'start' }));
  expect(focus, '送った後に見出しへフォーカスを移していない').toBeDefined();
  expect(focus!.arg).toEqual(expect.objectContaining({ preventScroll: true }));
}

describe('スマホの配置で見出しへフォーカスを移す時（detail-pane.md §0.1。PG-3-31 の自動の部分）', () => {
  beforeEach(() => {
    stubMatchMedia(false);
  });

  it('PG-3: ヘッダーの「お知らせ」→ #detail-title を scrollIntoView({ block: "start" }) で送ってから focus({ preventScroll: true })（PG-3-31）', async () => {
    install();
    await openMain();
    await openNotices();
    await expectTitleScrolledThenFocused();
  });

  it('PG-3: ヘッダーの「ピアグループを作る」→ 同じく見出しを上端にそろえて送ってからフォーカス（PG-3-31）', async () => {
    install();
    await openMain();
    await openCreate();
    await expectTitleScrolledThenFocused();
  });

  it('PG-3: ペインの中のボタンで表示が替わった時（お知らせの「閉じる」）も、同じく見出しを送ってからフォーカス（detail-pane.md §0.1 の「すべての場合」）（PG-3-31）', async () => {
    install();
    await openMain();
    await openNotices();
    records = [];
    fireEvent.click(within(detailPane()).getByRole('button', { name: '閉じる' }));
    await expectTitleScrolledThenFocused();
  });

  it('PG-3: 作るの「やめる」で戻った時も、同じく見出しを送ってからフォーカス（PG-3-31）', async () => {
    install();
    await openMain();
    await openCreate();
    records = [];
    fireEvent.click(within(detailPane()).getByRole('button', { name: 'やめる' }));
    await expectTitleScrolledThenFocused();
  });
});

// コードレビュー C2 の提案3: 見出しへ送る呼び出しのうち、上の4つ（お知らせ・作る・お知らせの「閉じる」・作るの「やめる」）の
// ほかの道（ペインの中のボタンで選ぶ＝selectFromPane、詳細の再試行、インターフェースの「もう一度読み込む」、お知らせの再試行）も、
// 前の「送らずにフォーカスだけ」に戻ると動作確認 C1 の軽微3 が戻るので、同じ形で確かめる（detail-pane.md §0.1「すべての場合」）
describe('スマホの配置で、ペインの中のボタン・再試行から見出しへフォーカスを移す時（detail-pane.md §0.1。コードレビュー C2 提案3）', () => {
  beforeEach(() => {
    stubMatchMedia(false);
  });

  it('PG-3: ピアの詳細の「共通の知人」の人を押す → 見出しを scrollIntoView({ block: "start" }) で送ってから focus({ preventScroll: true })（PG-3-31）', async () => {
    install();
    await openMain();
    await selectFromList('sato');
    await findDetailName('sato');
    records = [];
    fireEvent.click(within(detailPane()).getByRole('button', { name: NAME.suzuki }));
    await findDetailName('suzuki');
    await expectTitleScrolledThenFocused();
  });

  it('PG-3: ピアグループの詳細の「メンバー」の人を押す → 同じく見出しを送ってからフォーカス（PG-3-31）', async () => {
    const api = installLoggedInWithGroups();
    api.on(PATH2.group(GROUP_ID.bousai), json(200, GROUP_BOUSAI));
    await openMain();
    await selectGroupFromList(GROUP_NAME.bousai);
    await findDetailHeading(GROUP_NAME.bousai);
    records = [];
    const member = [...detailPane().querySelectorAll<HTMLElement>('button.person-chip')].find((b) =>
      text(b).startsWith(NAME.suzuki),
    );
    expect(member, 'メンバーの「鈴木」のボタンが無い').toBeDefined();
    fireEvent.click(member!);
    await findDetailName('suzuki');
    await expectTitleScrolledThenFocused();
  });

  it('PG-3: お知らせの「「◯◯」を見る」を押す → 同じく見出しを送ってからフォーカス（PG-3-31）', async () => {
    const api = installLoggedInWithGroups();
    api.on(PATH2.notifications, json(200, noticeList([createdNotice(1, 'bousai', 'suzuki', false)])));
    await openMain();
    await openNotices();
    await waitFor(() => expect(noticeItems()).toHaveLength(1));
    // Sprint 3 の読み替え: 返事の要らない項目は閉じて出るので、見出しの行を押して開いてから「見る」を押す（notifications.md §8.2）
    fireEvent.click(noticeOf(GROUP_NAME.bousai).querySelector('button.notice__toggle')!);
    records = [];
    fireEvent.click(
      within(noticeOf(GROUP_NAME.bousai)).getByRole('button', { name: `「${GROUP_NAME.bousai}」を見る` }),
    );
    await waitForDetailTitle('ピアグループの詳細');
    await expectTitleScrolledThenFocused();
  });

  it('PG-3: ピアの詳細の読み込みに失敗 →「もう一度読み込む」→ 同じく見出しを送ってからフォーカス（PG-3-31）', async () => {
    const api = install();
    api.on(PATH.detail('sato'), () => ERR.dbUnavailable());
    await openMain();
    await selectFromList('sato');
    await waitFor(() => expect(text(detailPane())).toContain('データベースに接続できません'));
    api.on(PATH.detail('sato'), json(200, DETAIL.sato));
    records = [];
    fireEvent.click(within(detailPane()).getByRole('button', { name: 'もう一度読み込む' }));
    await expectTitleScrolledThenFocused();
    await findDetailName('sato');
  });

  it('PG-3: 作るの表示でインターフェースの読み込みに失敗 →「もう一度読み込む」→ 同じく見出しを送ってからフォーカス（peer-group.md §2.7）（PG-3-31）', async () => {
    const api = install();
    api.on(PATH2.interfaces, () => ERR.dbUnavailable());
    await openMain();
    await openCreate();
    await waitFor(() => expect(text(detailPane())).toContain('データベースに接続できません'));
    api.on(PATH2.interfaces, json(200, INTERFACE_CATALOG));
    records = [];
    fireEvent.click(within(detailPane()).getByRole('button', { name: 'もう一度読み込む' }));
    await expectTitleScrolledThenFocused();
    await findInterfaceBox('データ分析');
  });

  it('PG-3: お知らせの読み込みに失敗 →「もう一度読み込む」→ 同じく見出しを送ってからフォーカス（PG-3-31）', async () => {
    const api = install();
    api.on(PATH2.notifications, () => ERR.dbUnavailable());
    await openMain();
    await openNotices();
    await waitFor(() => expect(text(detailPane())).toContain('データベースに接続できません'));
    api.on(PATH2.notifications, json(200, noticeList([])));
    records = [];
    fireEvent.click(within(detailPane()).getByRole('button', { name: 'もう一度読み込む' }));
    await expectTitleScrolledThenFocused();
  });
});

describe('PC の配置では送り方を変えない（detail-pane.md §0.1「PC は今のまま」）', () => {
  beforeEach(() => {
    stubMatchMedia(true);
  });

  it('PG-3: PC でヘッダーの「お知らせ」→ 見出しへフォーカスは移るが、見出しの scrollIntoView は呼ばず、focus に preventScroll を付けない（PG-3-31）', async () => {
    install();
    await openMain();
    await openNotices();
    await waitFor(() => expect(document.activeElement).toBe(title()));
    expect(records.filter((r) => r.kind === 'scroll' && r.el === title())).toEqual([]);
    const focus = records.filter((r) => r.kind === 'focus' && r.el === title()).at(-1);
    expect(focus).toBeDefined();
    expect((focus!.arg as FocusOptions | undefined)?.preventScroll ?? false).toBe(false);
  });
});

describe('作った直後の「仲間を誘う」の <summary> の送り方（peer-group.md §4.5。PG-4-25 の補足）', () => {
  for (const [label, isPc] of [
    ['PC', true],
    ['スマホ', false],
  ] as const) {
    it(`PG-4: ${label} で作るのに成功 → <summary> を scrollIntoView({ block: "center" }) で送ってから focus({ preventScroll: true })（PG-4-25）`, async () => {
      stubMatchMedia(isPc);
      const api = install();
      await openMain();
      api.on(PATH.network('self'), json(200, NETWORK_SELF_WITH_CREATED));
      await openCreate();
      setValue(nameInput(), '新しい会');
      setValue(purposeInput(), '目的');
      fireEvent.click(await findInterfaceBox('地域を元気にしたい'));
      fireEvent.click(submitButton());
      await waitForDetailTitle('ピアグループの詳細');
      const summary = inviteDetails()?.querySelector('summary');
      expect(summary).toBeTruthy();
      await waitFor(() => expect(document.activeElement).toBe(summary));
      const { scroll, focus } = lastScrollThenFocus(summary!);
      expect(scroll, '<summary> を送っていない').toBeDefined();
      expect(scroll!.arg).toEqual(expect.objectContaining({ block: 'center' }));
      expect(focus).toBeDefined();
      expect(focus!.arg).toEqual(expect.objectContaining({ preventScroll: true }));
    });
  }
});
