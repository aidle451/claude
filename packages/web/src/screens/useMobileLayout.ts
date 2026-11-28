// スマホのタブとシートから、各ペインに渡す見せ方の値を作る（mobile.md §3.3 の表・§4.3・§5、graph-style.md §15.6）。
// PC はどれも使わない（どのペインにも inert・data-active を付けない）。MainScreen から分けた（T6-1）
import type { DetailMobile } from './DetailPane';
import type { SheetSize, TabPanel } from './mobile-nav';
import type { PaneView } from './pane';
import type { MobileNav } from './useMobileNav';
import { useSheetMoved } from './useSheetMoved';

/** 詳細シートの画面での位置（見えている所の計算に使う。graph-style.md §15.6） */
export function measureSheet(): DOMRect | null {
  const el = document.getElementById('detail');
  if (!el || el.hidden || el.getAttribute('data-presentation') !== 'sheet') return null;
  return el.getBoundingClientRect();
}

type Options = {
  mobile: boolean;
  view: PaneView;
  hasSelection: boolean;
};

export type MobileLayout = {
  /** 詳細シートが見えているか（スマホのつながりのタブで、詳細の表示・選んでいる・シートが開いている） */
  sheetShown: boolean;
  /** シートの上端が動いた回数（図の部品へ知らせる） */
  sheetMoved: number;
  /** 図の部品へ渡すシートの高さ（PC・選んでいない時は閉じている扱い） */
  graphSheet: SheetSize;
  /** 図の「詳細を開く」（出さない時は null。mobile.md §4.3） */
  onOpenDetail: (() => void) | null;
  /** 詳細のペインのスマホの見せ方（PC は null） */
  detailMobile: DetailMobile | null;
  /** タブのパネルの印（PC は null） */
  panel: (name: TabPanel['name'], active: boolean) => TabPanel | null;
};

export function useMobileLayout(nav: MobileNav, { mobile, view, hasSelection }: Options): MobileLayout {
  const tab = nav.tab;
  const sheetShown = mobile && tab === 'graph' && view === 'selection' && hasSelection && nav.sheet !== 'closed';
  // シートが見えている間、上端が動いたら図の部品へ知らせる（graph-style.md §15.6 の表の最後の行）
  const sheetMoved = useSheetMoved(sheetShown, measureSheet);

  /** シートの「閉じる」・Esc。選択は残し、フォーカスは「詳細を開く」へ（M3。mobile.md §5.1・§5.5） */
  function closeSheet() {
    nav.setSheet('closed');
    nav.requestFocus('open-detail');
  }

  /** 「詳細を開く」: シートを低く開き（GET は呼ばない）、見出しへ（mobile.md §4.3） */
  function openSheet() {
    nav.setSheet('low');
    nav.requestFocus('detail-title');
  }

  const detailPanelActive = (tab === 'notices' && view === 'notifications') || (tab === 'me' && view === 'create');
  const detailMobile: DetailMobile | null = mobile
    ? {
        presentation: view === 'selection' ? 'sheet' : 'panel',
        hidden: tab === 'graph' && !sheetShown,
        inert: tab !== 'graph' && !detailPanelActive,
        sheet: sheetShown && nav.sheet !== 'closed' ? nav.sheet : null,
        onToggleSize: () => nav.setSheet((s) => (s === 'high' ? 'low' : 'high')),
        onClose: closeSheet,
      }
    : null;

  return {
    sheetShown,
    sheetMoved,
    graphSheet: mobile && hasSelection ? nav.sheet : 'closed',
    onOpenDetail: mobile && hasSelection && !sheetShown && view === 'selection' ? openSheet : null,
    detailMobile,
    panel: (name, active) => (mobile ? { name, active } : null),
  };
}
