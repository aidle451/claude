// 左のペイン「探す・一覧」（docs/design/ui/search.md §1・graph.md §9.1）。「相手を探す」と「図の人とピアグループを一覧で選ぶ」を入れる。
// PC ではたためる（細い帯になる）。たたむ状態は PC の配置の時だけ効かせ、スマホの配置では中身をいつも出す（§1.4「配置との関係」）
import type { ReactNode } from 'react';
import { useEffect, useRef } from 'react';

type Props = {
  layout: 'pc' | 'mobile';
  /** 利用者がたたんだか（スマホの配置になっても持ち続ける） */
  collapsed: boolean;
  onCollapsedChange: (collapsed: boolean) => void;
  children: ReactNode;
};

export const SIDE_BODY_ID = 'side-body';

export function SidePane({ layout, collapsed, onCollapsedChange, children }: Props) {
  const toggleRef = useRef<HTMLButtonElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const folded = collapsed && layout === 'pc';

  // スマホの配置になった時にたたむボタンにフォーカスがあれば（ボタンが消えるので）「相手を探す」の <summary> へ移す
  useEffect(() => {
    if (layout !== 'mobile' || document.activeElement !== toggleRef.current) return;
    bodyRef.current?.querySelector<HTMLElement>('summary')?.focus();
  }, [layout]);

  return (
    <aside className="side-pane" data-collapsed={folded ? 'true' : undefined} aria-labelledby="side-title">
      <h2 id="side-title" className="visually-hidden">
        探す・一覧
      </h2>
      {/* スマホの配置では CSS で隠す（読み上げ・Tab の順にも入らない。search.md §1.4） */}
      <button
        ref={toggleRef}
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
      <div id={SIDE_BODY_ID} ref={bodyRef} className="side-pane__body" hidden={folded}>
        {children}
      </div>
    </aside>
  );
}
