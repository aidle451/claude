// スマホの下のタブと詳細シートの状態（mobile.md §3・§5・§9・§14）。PC では使わない（PC の配置では状態を見ずに3ペインで出す）
import type { PaneView } from './pane';

/** 下のタブ（M1。つながり・探す・一覧・お知らせ・自分） */
export type MobileTab = 'graph' | 'search' | 'notices' | 'me';

/** 詳細シートの高さ（M5。閉じている・低い・広い。mobile.md §5.2） */
export type SheetSize = 'closed' | 'low' | 'high';

/** 本文の中のパネルの印（data-tab-panel）。今のタブでないパネルは inert と data-active="false" で隠す（mobile.md §3.3） */
export type TabPanel = { name: 'search' | 'graph' | 'me'; active: boolean };

/**
 * パネルに付ける属性。PC（null）では何も付けない（どのペインにも inert・data-active="false" を残さない。mobile.md §14）。
 * hidden（display: none）は使わない（グラフのキャンバスの大きさが 0 になり、戻した時に図が作り直されるため。mobile.md §3.3）
 */
export function tabPanelAttrs(panel: TabPanel | null): {
  'data-tab-panel'?: TabPanel['name'];
  'data-active'?: 'false';
  inert?: boolean;
} {
  if (panel === null) return {};
  return panel.active
    ? { 'data-tab-panel': panel.name }
    : { 'data-tab-panel': panel.name, 'data-active': 'false', inert: true };
}

/**
 * 幅を 1023px 以下にした時に出すタブ（mobile.md §9 の末尾）。お知らせを出していればお知らせ、作るなら自分、それ以外はつながり。
 * フォーカスの場所では決めない（同じ操作で結果が変わらないように）
 */
export function tabForView(view: PaneView): MobileTab {
  if (view === 'notifications') return 'notices';
  if (view === 'create') return 'me';
  return 'graph';
}

/** 今のタブ（と詳細の表示）でフォーカスを移す見出しの id（mobile.md §3.1。作るの表示の間は作るの見出し） */
export function tabHeadingId(tab: MobileTab, view: PaneView): string {
  if (tab === 'graph') return 'graph-center-title';
  if (tab === 'search') return 'side-title';
  if (tab === 'me' && view !== 'create') return 'me-title';
  return 'detail-title';
}
