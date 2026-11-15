// スマホの下のタブ・詳細シートの状態と、それに伴うフォーカスの移し方（mobile.md §3・§5・§9・§14）。
// - タブ（mobileTab）とシートの高さ（sheet）を持つ。ログアウトでは MainScreen ごと作り直すので捨てられる
// - 幅を 1023px 以下にした時は、詳細の表示（PaneView）からタブを決め、選んでいればシートを低く開く（§9 の末尾）
// - フォーカスは描いた後に移す（隠れていた部品は inert・hidden が外れるまでフォーカスできないため）
// - 幅をまたいだ時、フォーカスがあった部品が消えた・隠れた所に入ったら、出す側の見出しへ移す（§9「PC → スマホのフォーカス」）
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DETAIL_TITLE_ID,
  GRAPH_CENTER_TITLE_ID,
  ME_TITLE_ID,
  SIDE_TITLE_ID,
  focusById,
  focusDetailTitle,
} from './focus-targets';
import { type MobileTab, type SheetSize, tabForView, tabHeadingId } from './mobile-nav';
import type { PaneView } from './pane';

/** 描いた後にフォーカスを移す先 */
export type FocusTarget = 'detail-title' | 'center-title' | 'side-title' | 'me-title' | 'open-detail' | 'create-button';

/** 選択中の行の「詳細を開く」と、自分のタブの「ピアグループを作る」（フォーカスの移り先。mobile.md §9 の表） */
const OPEN_DETAIL_SELECTOR = '.graph-open-detail';
const CREATE_BUTTON_SELECTOR = '.me-pane__create';

export type MobileNav = {
  tab: MobileTab;
  setTab: (tab: MobileTab) => void;
  sheet: SheetSize;
  setSheet: (next: SheetSize | ((prev: SheetSize) => SheetSize)) => void;
  /** 次に描いた後に、フォーカスを target へ移す */
  requestFocus: (target: FocusTarget) => void;
};

/** 見出しの id から、描いた後にフォーカスを移す先へ（タブの見出しの決め方を tabHeadingId の1か所にまとめるため） */
const HEADING_TARGETS: Record<string, FocusTarget> = {
  [GRAPH_CENTER_TITLE_ID]: 'center-title',
  [SIDE_TITLE_ID]: 'side-title',
  [ME_TITLE_ID]: 'me-title',
  [DETAIL_TITLE_ID]: 'detail-title',
};

/** 今のタブ（と詳細の表示）の見出しへフォーカスを移す先（mobile.md §3.1。決め方は tabHeadingId と同じ） */
export function tabHeadingTarget(tab: MobileTab, view: PaneView): FocusTarget {
  return HEADING_TARGETS[tabHeadingId(tab, view)] ?? 'detail-title';
}

function focusTarget(target: FocusTarget): void {
  switch (target) {
    case 'detail-title':
      focusDetailTitle();
      return;
    case 'center-title':
      focusById(GRAPH_CENTER_TITLE_ID);
      return;
    case 'side-title':
      focusById(SIDE_TITLE_ID);
      return;
    case 'me-title':
      focusById(ME_TITLE_ID);
      return;
    case 'open-detail':
      document.querySelector<HTMLElement>(OPEN_DETAIL_SELECTOR)?.focus({ preventScroll: true });
      return;
    case 'create-button':
      document.querySelector<HTMLElement>(CREATE_BUTTON_SELECTOR)?.focus({ preventScroll: true });
  }
}

/** 幅をまたいだ直前のフォーカスが、またいだ後に見失われたか（文書から外れた・inert や hidden の中・今のフォーカスが body） */
function focusLost(before: Element): boolean {
  const active = document.activeElement;
  return (
    !before.isConnected ||
    before.closest('[inert]') !== null ||
    before.closest('[hidden]') !== null ||
    active === null ||
    active === document.body
  );
}

export function useMobileNav(isPc: boolean, view: PaneView, hasSelection: boolean): MobileNav {
  const [tab, setTab] = useState<MobileTab>(() => (isPc ? 'graph' : tabForView(view)));
  const [sheet, setSheet] = useState<SheetSize>('closed');
  const [focusRequest, setFocusRequest] = useState<{ target: FocusTarget; n: number } | null>(null);

  // 幅をまたいだ時（PC → スマホ）は、描く前に詳細の表示からタブとシートを決める（同じ描画でそろえ、隠れる部品を一度も出さない）
  const [lastPc, setLastPc] = useState(isPc);
  if (lastPc !== isPc) {
    setLastPc(isPc);
    if (!isPc) {
      const next = tabForView(view);
      setTab(next);
      setSheet(next === 'graph' && hasSelection ? 'low' : 'closed');
    }
  }

  const requestFocus = useCallback((target: FocusTarget) => {
    setFocusRequest((f) => ({ target, n: (f?.n ?? 0) + 1 }));
  }, []);

  useEffect(() => {
    if (focusRequest !== null) focusTarget(focusRequest.target);
  }, [focusRequest]);

  // 幅が替わる直前（matchMedia の change を受けた時、描き直す前）のフォーカス。body なら覚えない（触っていない人のフォーカスを動かさない）
  const beforeSwitch = useRef<Element | null>(null);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(min-width: 1024px)');
    const remember = () => {
      const active = document.activeElement;
      beforeSwitch.current = active !== null && active !== document.body ? active : null;
    };
    mq.addEventListener('change', remember);
    return () => mq.removeEventListener('change', remember);
  }, []);

  // 出す側の見出し（PC はお知らせ・作るなら詳細の見出し、それ以外は中心の見出し。スマホはタブの見出し）
  const heading = isPc ? (view === 'selection' ? GRAPH_CENTER_TITLE_ID : DETAIL_TITLE_ID) : tabHeadingId(tab, view);
  const headingRef = useRef(heading);
  useEffect(() => {
    headingRef.current = heading;
  });

  const firstLayout = useRef(true);
  useEffect(() => {
    if (firstLayout.current) {
      firstLayout.current = false;
      return;
    }
    const before = beforeSwitch.current;
    beforeSwitch.current = null;
    if (before === null || !focusLost(before)) return;
    const id = headingRef.current;
    if (id === DETAIL_TITLE_ID) focusDetailTitle();
    else focusById(id);
  }, [isPc]);

  return { tab, setTab, sheet, setSheet, requestFocus };
}
