// 詳細シートに隠れた選んだ点と中心を、見える所へずらす（graph-style.md §15.6・§18.7。量は純関数 revealPan が決める）。
// ずらす操作（reveal・revealIfSheet）と、ずらせなかった印・利用者が図を動かした印を持つ useSheetReveal と、
// シートに関わる3つの effect（開いた・高さを替えた・閉じた時、開いたまま別の点を選んだ時、開いたまま上端が動いた時）の
// useSheetRevealEffects に分ける。effect は図を作り直す effect の後に走らせるため、部品の中の元の位置で呼ぶ
import type { Network } from '@scb/shared';
import type { Core } from 'cytoscape';
import { type RefObject, useCallback, useEffect, useRef } from 'react';
import { revealPan } from '../../graph/reveal';
import { GRAPH_TOKENS } from '../../graph/tokens';
import type { SheetSize } from '../mobile-nav';

type Latest = {
  network: Network | null;
  selectedId: string | null;
  visible: boolean;
  sheet: SheetSize;
  measureSheet?: () => DOMRect | null;
};

/** 見えている所（キャンバスの左上を 0 にした画面の px） */
type Area = { top: number; bottom: number; left: number; right: number };

export type SheetReveal = {
  /** 選んだ点と中心を見えている所へずらす。withSheet が false なら、キャンバス全体を見えている所にする（閉じた時） */
  reveal: (withSheet: boolean) => void;
  /** シートが開いて見えている時だけ、シートより上へずらす */
  revealIfSheet: () => void;
  /** 利用者が図を動かした（指・マウスで送る・拡大する。プログラムからの pan・zoom では呼ばない） */
  noteUserMoved: () => void;
  /** シートを開いた・高さを替えた・閉じた後に呼ぶ */
  afterSheet: (sheet: SheetSize) => void;
  /** シートが開いたまま上端が動いた後に呼ぶ */
  afterSheetMoved: () => void;
  /** 部品を外す時の片付け */
  reset: () => void;
};

export function useSheetReveal(
  cyRef: RefObject<Core | null>,
  containerRef: RefObject<HTMLDivElement | null>,
  latest: RefObject<Latest>,
): SheetReveal {
  // シートに隠れた点をずらせなかった（見えている所が狭すぎた）印。利用者が図を動かした・別の点を選んだ・閉じた時に呼んだで消す（§15.6）
  const revealSkipped = useRef(false);
  // 前にずらした後に利用者が図を動かした印。シートの上端が動いただけの時は、これが立っていればずらさない
  // （利用者が見ている所を中身の伸び縮みで動かさない。§15.6 の表の最後の行）。表のほかの行で呼んだ時に下ろす
  const userMoved = useRef(false);

  /**
   * 選んだ点と中心を、見えている所に入るまでずらす（graph-style.md §15.6）。拡大率は変えず、図も作り直さない。
   * 選んだ点が図にいない時は何もしない
   */
  const reveal = useCallback(
    (withSheet: boolean) => {
      const cy = cyRef.current;
      const container = containerRef.current;
      const { selectedId: sel, network: net, measureSheet: measure } = latest.current;
      userMoved.current = false;
      if (!cy || !container || sel === null) return;
      const node = cy.$id(sel);
      if (node.empty()) return;
      const area: Area = { top: 0, left: 0, right: container.clientWidth, bottom: container.clientHeight };
      if (withSheet) {
        const sheetBox = measure?.() ?? null;
        if (sheetBox !== null) {
          const canvasBox = container.getBoundingClientRect();
          area.bottom = Math.min(area.bottom, sheetBox.top - canvasBox.top);
        }
      }
      const centerId = net?.center ?? null;
      const center = centerId !== null && centerId !== sel ? cy.$id(centerId) : null;
      const second = center !== null && center.nonempty() ? center.renderedPosition() : null;
      const d = revealPan(node.renderedPosition(), second, area, GRAPH_TOKENS.revealMargin);
      revealSkipped.current = d === null;
      if (d !== null && (d.dx !== 0 || d.dy !== 0)) cy.panBy({ x: d.dx, y: d.dy });
    },
    [cyRef, containerRef, latest],
  );

  const revealIfSheet = useCallback(() => {
    const { visible: shown, sheet: size } = latest.current;
    if (shown && size !== 'closed') reveal(true);
  }, [latest, reveal]);

  const noteUserMoved = useCallback(() => {
    revealSkipped.current = false;
    userMoved.current = true;
  }, []);

  // 閉じた時は、前にずらせなかった時だけキャンバス全体で入れる（§15.6 の「呼ぶ時」）
  const afterSheet = useCallback(
    (sheet: SheetSize) => {
      if (!latest.current.visible) return;
      if (sheet !== 'closed') {
        reveal(true);
        return;
      }
      if (revealSkipped.current) reveal(false);
      revealSkipped.current = false;
    },
    [latest, reveal],
  );

  // 前に呼んだ後に利用者が図を動かしていなければ、動いた後の見えている所で入れ直す（§15.6 の表の最後の行）
  const afterSheetMoved = useCallback(() => {
    if (!userMoved.current) revealIfSheet();
  }, [revealIfSheet]);

  const reset = useCallback(() => {
    revealSkipped.current = false;
    userMoved.current = false;
  }, []);

  return { reveal, revealIfSheet, noteUserMoved, afterSheet, afterSheetMoved, reset };
}

/** シートに関わる3つの effect（§15.6 の「呼ぶ時」） */
export function useSheetRevealEffects(
  sheetReveal: SheetReveal,
  sheet: SheetSize,
  selectedId: string | null,
  sheetMoved: number,
): void {
  const { afterSheet, afterSheetMoved, revealIfSheet } = sheetReveal;
  // 詳細シートを開いた・高さを替えた・閉じた時
  const lastSheet = useRef<SheetSize>(sheet);
  useEffect(() => {
    const before = lastSheet.current;
    lastSheet.current = sheet;
    if (before !== sheet) afterSheet(sheet);
  }, [sheet, afterSheet]);

  // シートが開いたまま別の点を選んだ時も入れる（§15.6）
  useEffect(() => {
    revealIfSheet();
  }, [selectedId, revealIfSheet]);

  // シートが開いたまま上端が動いた時（詳細が届いて伸びた・欄が増えた減った・窓の大きさが変わった）
  const lastSheetMoved = useRef(sheetMoved);
  useEffect(() => {
    if (lastSheetMoved.current === sheetMoved) return;
    lastSheetMoved.current = sheetMoved;
    afterSheetMoved();
  }, [sheetMoved, afterSheetMoved]);
}
