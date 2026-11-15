// 詳細シートの上端の位置が変わったことを数で知らせる（graph-style.md §15.6 の「呼ぶ時」の表の最後の行。mobile.md §5.4）。
// 図で点を押すとシートは「詳細を読み込み中…」の短い高さで開き、詳細が届くと伸びる。開いた時の1回のずらしだけでは、
// 伸びたシートの下に選んだ点が隠れるため、上端が動くたびに図の部品へ知らせる。
// シートは本文の下端に付いているので、上端は高さの変わり（ResizeObserver）と窓の大きさの変わりで動く
import { useEffect, useState } from 'react';

/** 上端がこれ以上動いた時だけ知らせる（同じ描画で何度も呼ばない） */
const MIN_MOVE_PX = 1;

/**
 * active（シートが開いて見えている）の間、measure が返すシートの上端を見張り、1px 以上動くたびに1つ増える数を返す。
 * 見張り始めた時の位置を基準にするので、開いた直後の知らせ（ResizeObserver は見始めた直後に1回知らせる）では増えない
 */
export function useSheetMoved(active: boolean, measure: () => DOMRect | null): number {
  const [moved, setMoved] = useState(0);

  useEffect(() => {
    if (!active) return;
    let lastTop = measure()?.top ?? null;
    const check = () => {
      const top = measure()?.top ?? null;
      if (top === null) return;
      if (lastTop !== null && Math.abs(top - lastTop) < MIN_MOVE_PX) return;
      lastTop = top;
      setMoved((n) => n + 1);
    };
    const el = document.getElementById('detail');
    let observer: ResizeObserver | null = null;
    // jsdom には ResizeObserver が無い。無い時は窓の大きさの変わりだけを見る
    if (el && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(check);
      observer.observe(el);
    }
    window.addEventListener('resize', check);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', check);
    };
  }, [active, measure]);

  return moved;
}
