// 見出しへフォーカスを移す時の画面の送り方のテスト（Sprint 2 サイクル2。動作確認 C1 の軽微3・参考6）
// 受入条件: PG-3-31（手動。スマホでの見出しの送り位置）の自動で確かめられる部分。位置そのもの（上から 40px 以内）は jsdom で測れないので手動の確認で行う
// 画面仕様: docs/design/ui/detail-pane.md §0.1・§8（PC は今のまま）、peer-group.md §4.5（作った直後は <summary> を scrollIntoView({ block: 'center' }) の後に
// focus({ preventScroll: true })）
// Sprint 5 の読み替え（sprint-5.md「Sprint 0〜4 の受入条件の読み替え」の1行目。S4-1-22）: スマホはページを送らない作りになり、
// 見出しへは「そのパネル・シートの中身の入れ物の送り位置を 0 にしてから focus({ preventScroll: true })」で移す。scrollIntoView・window.scrollTo は
// 呼ばない（mobile.md §5.5・detail-pane.md §10.2）。入口もヘッダーから下のタブ・「自分」のタブに替わった（S4-1-23）。PC の describe は変えていない
// jsdom には scrollIntoView が無いので、テストの中で記録する関数を置き、呼ばれた順・要素・引数を確かめる（detail-pane.md §0.1「確かめ方」）。
// scrollTop の書き込みと window.scrollTo も記録する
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
import {
  clickTab,
  openCreateFromMe,
  openNoticesTab,
  queryOpenDetailButton,
  sheetCloseButton,
  waitForTab,
} from './test/mobile-screen';

vi.mock('./graph/createCy', async () => {
  const m = await import('./test/cy-registry');
  return { createCy: await m.loadFakeCreateCy() };
});

type CallRecord = {
  kind: 'scroll' | 'focus' | 'scrollTop' | 'scrollTo';
  el: Element | null;
  arg: unknown;
  seq: number;
};
let records: CallRecord[] = [];
let seq = 0;
const originalFocus = HTMLElement.prototype.focus;
const originalScrollTop = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop');
const originalScrollTo = window.scrollTo;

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
  // 中身の入れ物の送り位置（scrollTop）の書き込みと、ページ全体の送り（window.scrollTo）を記録する（Sprint 5。S4-1-22）
  Object.defineProperty(Element.prototype, 'scrollTop', {
    configurable: true,
    get(this: Element) {
      return originalScrollTop?.get ? (originalScrollTop.get.call(this) as number) : 0;
    },
    set(this: Element, v: number) {
      records.push({ kind: 'scrollTop', el: this, arg: v, seq: (seq += 1) });
      originalScrollTop?.set?.call(this, v);
    },
  });
  window.scrollTo = ((...args: unknown[]) => {
    records.push({ kind: 'scrollTo', el: null, arg: args, seq: (seq += 1) });
  }) as typeof window.scrollTo;
});

afterEach(() => {
  cleanup();
  HTMLElement.prototype.focus = originalFocus;
  delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  if (originalScrollTop) Object.defineProperty(Element.prototype, 'scrollTop', originalScrollTop);
  window.scrollTo = originalScrollTo;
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

/**
 * Sprint 5 のスマホの決まり（S4-1-22。mobile.md §5.5）: 見出し #detail-title へ、ページを送らずにフォーカスを移す。
 * (1) scrollIntoView・window.scrollTo を呼ばない (2) フォーカスは preventScroll: true (3) その前に、見出しを含む入れ物の scrollTop を 0 にした
 */
async function expectTitleFocusedWithoutPageScroll() {
  await waitFor(() => expect(document.activeElement).toBe(title()));
  expect(records.filter((r) => r.kind === 'scroll').map((r) => r.el?.id || r.el?.className)).toEqual([]);
  expect(records.filter((r) => r.kind === 'scrollTo')).toEqual([]);
  const focus = records.filter((r) => r.kind === 'focus' && r.el === title()).at(-1);
  expect(focus, '見出しへフォーカスを移していない').toBeDefined();
  expect(focus!.arg).toEqual(expect.objectContaining({ preventScroll: true }));
  const reset = records.find(
    (r) => r.kind === 'scrollTop' && r.arg === 0 && r.seq < focus!.seq && r.el !== null && r.el.contains(title()),
  );
  expect(reset, '見出しを含む入れ物の送り位置を 0 にしてからフォーカスしていない').toBeDefined();
}

/** ページを送っていない（scrollIntoView・window.scrollTo を呼んでいない） */
function expectNoPageScroll() {
  expect(records.filter((r) => r.kind === 'scroll')).toEqual([]);
  expect(records.filter((r) => r.kind === 'scrollTo')).toEqual([]);
}

describe('スマホの配置で見出しへフォーカスを移す時（Sprint 5 で読み替え。mobile.md §5.5。PG-3-31・S4-1-22）', () => {
  beforeEach(() => {
    stubMatchMedia(false);
  });

  it('S4-1: 下のタブの「お知らせ」→ #detail-title へ、ページを送らずに（入れ物の送り位置を 0 にしてから preventScroll で）フォーカス（S4-1-22・PG-3-31）', async () => {
    install();
    await openMain();
    records = [];
    await openNoticesTab();
    await expectTitleFocusedWithoutPageScroll();
  });

  it('S4-1: 「自分」のタブの「ピアグループを作る」→ 同じくページを送らずに見出しへフォーカス（S4-1-22・PG-3-31）', async () => {
    install();
    await openMain();
    records = [];
    await openCreateFromMe();
    await expectTitleFocusedWithoutPageScroll();
  });

  it('S4-1: お知らせの「閉じる」→ 「つながり」のタブへ戻り、ページを送らない（何も選んでいないのでフォーカスは中心の見出し。mobile.md §7）（S4-1-22・PG-3-31）', async () => {
    install();
    await openMain();
    await openNoticesTab();
    records = [];
    fireEvent.click(within(detailPane()).getByRole('button', { name: '閉じる' }));
    await waitForTab('つながり');
    await waitFor(() => expect(document.activeElement?.id).toBe('graph-center-title'));
    expectNoPageScroll();
  });

  it('S4-1: 作るの「やめる」→ 自分のパネルに戻り、フォーカスは「ピアグループを作る」。ページを送らない（S4-1-22・S4-1-27）', async () => {
    install();
    await openMain();
    await openCreateFromMe();
    records = [];
    fireEvent.click(within(detailPane()).getByRole('button', { name: 'やめる' }));
    await waitFor(() => expect(text(document.activeElement)).toBe('ピアグループを作る'));
    expectNoPageScroll();
  });
});

describe('スマホの配置で、シート・パネルの中のボタン・行・再試行から見出しへフォーカスを移す時（Sprint 5 で読み替え。S4-1-22）', () => {
  beforeEach(() => {
    stubMatchMedia(false);
  });

  it('S4-1: 「探す・一覧」の図の一覧の行を押す → 「つながり」のタブ・シートが開き、ページを送らずに見出しへフォーカス（S4-1-22）', async () => {
    install();
    await openMain();
    clickTab('探す・一覧');
    records = [];
    await selectFromList('sato');
    await findDetailName('sato');
    await expectTitleFocusedWithoutPageScroll();
  });

  it('S4-1: シートを閉じてから「詳細を開く」→ ページを送らずに見出しへフォーカス（S4-1-22）', async () => {
    install();
    await openMain();
    clickTab('探す・一覧');
    await selectFromList('sato');
    await findDetailName('sato');
    fireEvent.click(sheetCloseButton());
    await waitFor(() => expect(queryOpenDetailButton()).not.toBeNull());
    records = [];
    fireEvent.click(queryOpenDetailButton()!);
    await expectTitleFocusedWithoutPageScroll();
  });

  it('PG-3: ピアの詳細の「共通の知人」の人を押す → ページを送らずに見出しへフォーカス（Sprint 5 の読み替え。S4-1-22）（PG-3-31）', async () => {
    install();
    await openMain();
    await selectFromList('sato');
    await findDetailName('sato');
    records = [];
    fireEvent.click(within(detailPane()).getByRole('button', { name: NAME.suzuki }));
    await findDetailName('suzuki');
    await expectTitleFocusedWithoutPageScroll();
  });

  it('PG-3: ピアグループの詳細の「メンバー」の人を押す → 同じ（Sprint 5 の読み替え。S4-1-22）（PG-3-31）', async () => {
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
    await expectTitleFocusedWithoutPageScroll();
  });

  it('PG-3: お知らせの「「◯◯」を見る」を押す → 「つながり」のタブ・シートが開き、同じ（Sprint 5 の読み替え。S4-1-22）（PG-3-31）', async () => {
    const api = installLoggedInWithGroups();
    api.on(PATH2.notifications, json(200, noticeList([createdNotice(1, 'bousai', 'suzuki', false)])));
    await openMain();
    await openNoticesTab();
    await waitFor(() => expect(noticeItems()).toHaveLength(1));
    // Sprint 3 の読み替え: 返事の要らない項目は閉じて出るので、見出しの行を押して開いてから「見る」を押す（notifications.md §8.2）
    fireEvent.click(noticeOf(GROUP_NAME.bousai).querySelector('button.notice__toggle')!);
    records = [];
    fireEvent.click(
      within(noticeOf(GROUP_NAME.bousai)).getByRole('button', { name: `「${GROUP_NAME.bousai}」を見る` }),
    );
    await waitForDetailTitle('ピアグループの詳細');
    await expectTitleFocusedWithoutPageScroll();
  });

  it('PG-3: ピアの詳細の読み込みに失敗 →「もう一度読み込む」→ 同じ（Sprint 5 の読み替え。S4-1-22）（PG-3-31）', async () => {
    const api = install();
    api.on(PATH.detail('sato'), () => ERR.dbUnavailable());
    await openMain();
    await selectFromList('sato');
    await waitFor(() => expect(text(detailPane())).toContain('データベースに接続できません'));
    api.on(PATH.detail('sato'), json(200, DETAIL.sato));
    records = [];
    fireEvent.click(within(detailPane()).getByRole('button', { name: 'もう一度読み込む' }));
    await expectTitleFocusedWithoutPageScroll();
    await findDetailName('sato');
  });

  it('PG-3: 作るの表示でインターフェースの読み込みに失敗 →「もう一度読み込む」→ 同じ（Sprint 5 の読み替え。S4-1-22）（PG-3-31）', async () => {
    const api = install();
    api.on(PATH2.interfaces, () => ERR.dbUnavailable());
    await openMain();
    await openCreateFromMe();
    await waitFor(() => expect(text(detailPane())).toContain('データベースに接続できません'));
    api.on(PATH2.interfaces, json(200, INTERFACE_CATALOG));
    records = [];
    fireEvent.click(within(detailPane()).getByRole('button', { name: 'もう一度読み込む' }));
    await expectTitleFocusedWithoutPageScroll();
    await findInterfaceBox('データ分析');
  });

  it('PG-3: お知らせの読み込みに失敗 →「もう一度読み込む」→ 同じ（Sprint 5 の読み替え。S4-1-22）（PG-3-31）', async () => {
    const api = install();
    api.on(PATH2.notifications, () => ERR.dbUnavailable());
    await openMain();
    await openNoticesTab();
    await waitFor(() => expect(text(detailPane())).toContain('データベースに接続できません'));
    api.on(PATH2.notifications, json(200, noticeList([])));
    records = [];
    fireEvent.click(within(detailPane()).getByRole('button', { name: 'もう一度読み込む' }));
    await expectTitleFocusedWithoutPageScroll();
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

describe('作った直後の「仲間を誘う」の <summary> の送り方（peer-group.md §4.5・§8.1。PG-4-25 の補足）', () => {
  it('PG-4: PC で作るのに成功 → <summary> を scrollIntoView({ block: "center" }) で送ってから focus({ preventScroll: true })（PG-4-25）', async () => {
    stubMatchMedia(true);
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

  // Sprint 5 の読み替え（peer-group.md §8.1）: スマホでは「真ん中あたりへ送ってから」を詳細シートの中身の入れ物の中で行い、ページは送らない。
  // 入れ物の中での送り方（scrollIntoView を使うか、入れ物の scrollTop を計算するか）は決めていないので、ページを送らないこと
  // （window.scrollTo を呼ばない）とフォーカスの形だけを確かめる
  it('PG-4: スマホで作るのに成功 → 「つながり」のタブの広いシートで <summary> へ focus({ preventScroll: true })。window.scrollTo は呼ばない（Sprint 5 の読み替え。S4-1-27）（PG-4-25）', async () => {
    stubMatchMedia(false);
    const api = install();
    await openMain();
    api.on(PATH.network('self'), json(200, NETWORK_SELF_WITH_CREATED));
    await openCreateFromMe();
    setValue(nameInput(), '新しい会');
    setValue(purposeInput(), '目的');
    fireEvent.click(await findInterfaceBox('地域を元気にしたい'));
    fireEvent.click(submitButton());
    await waitForDetailTitle('ピアグループの詳細');
    const summary = inviteDetails()?.querySelector('summary');
    expect(summary).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(summary));
    const focus = records.filter((r) => r.kind === 'focus' && r.el === summary).at(-1);
    expect(focus!.arg).toEqual(expect.objectContaining({ preventScroll: true }));
    expect(records.filter((r) => r.kind === 'scrollTo')).toEqual([]);
  });
});
