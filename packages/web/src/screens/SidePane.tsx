// 左のペイン「探す・一覧」（docs/design/ui/search.md §1・graph.md §9.1）。「相手を探す」と「図の人とピアグループを一覧で選ぶ」を入れる。
// PC ではたためる（細い帯になる）。たたむ状態は PC の配置の時だけ効かせ、スマホの配置では中身をいつも出す（§1.4「配置との関係」）。
// スマホでは下のタブ「探す・一覧」のパネルになり、見出しを見せる。たたむボタンは描かない（mobile.md §6・§9）
import type { ReactNode } from 'react';
import { type TabPanel, tabPanelAttrs } from './mobile-nav';

type Props = {
  layout: 'pc' | 'mobile';
  /** 利用者がたたんだか（スマホの配置になっても持ち続ける） */
  collapsed: boolean;
  onCollapsedChange: (collapsed: boolean) => void;
  /** スマホの下のタブのパネルとしての状態（PC は null） */
  tabPanel: TabPanel | null;
  children: ReactNode;
};

export const SIDE_BODY_ID = 'side-body';

export function SidePane({ layout, collapsed, onCollapsedChange, tabPanel, children }: Props) {
  const folded = collapsed && layout === 'pc';

  return (
    <aside
      className="side-pane"
      data-collapsed={folded ? 'true' : undefined}
      aria-labelledby="side-title"
      {...tabPanelAttrs(tabPanel)}
    >
      {/* スマホではタブを押した時のフォーカスの行き先なので見せる（mobile.md §6）。PC は見えない見出し */}
      <h2
        id="side-title"
        className={layout === 'mobile' ? 'side-pane__title' : 'visually-hidden'}
        tabIndex={layout === 'mobile' ? -1 : undefined}
      >
        探す・一覧
      </h2>
      {/* スマホでは描かない（幅をまたいだ時のフォーカスは MainScreen が出すタブの見出しへ移す。mobile.md §9） */}
      {layout === 'pc' && (
        <button
          type="button"
          className="side-pane__toggle"
          aria-expanded={!folded}
          aria-controls={SIDE_BODY_ID}
          title={folded ? '探す・一覧を開く' : undefined}
          onClick={() => onCollapsedChange(!folded)}
        >
          {folded ? (
            <>
              <span aria-hidden="true">»</span>
              <span className="visually-hidden">探す・一覧を開く</span>
            </>
          ) : (
            <>
              <span aria-hidden="true">« たたむ</span>
              <span className="visually-hidden">探す・一覧をたたむ</span>
            </>
          )}
        </button>
      )}
      <div id={SIDE_BODY_ID} className="side-pane__body" hidden={folded}>
        {children}
      </div>
    </aside>
  );
}
