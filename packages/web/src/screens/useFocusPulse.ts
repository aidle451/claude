// 注目の線の印と脈打ち（graph-style.md §11・§15.1・§15.2、graph.md §9.8 の B3・B4）。
// キャンバス（GraphCanvas）から、印の付け直しと「いつ脈打つか」の判定だけをここへ分けた。
//
// 脈打つ時: 注目の点が変わった時のほか、自分の操作による図の静かな取り直し（承認・賛成での成立・自動成立・誘いへの参加・
// ピアグループを作る・成立のお知らせの「見る」）の成功で作り直した図で、押す前より注目の線の id の組が増えた時（§15.1）。
// 取り直しの応答を待つ間（pulseHold が hold）は脈打たず、押す前の注目の点と線の組を覚えておく。
// 待ちの間に別のきっかけの取り直しが来たら（token が替わる）、待っている脈打ちは捨て、後のきっかけが始まった時に
// 今見えている図から数え直した組で決める（§15.2）。待ちの状態そのものは useNetworkGraph の pulseHold の1か所に持つ
import type { Core } from 'cytoscape';
import { type RefObject, useCallback, useRef } from 'react';
import { applyFocus, FOCUS_EDGE_CLASS, focusEdgesGrew, startFocusPulse } from '../graph/focus';
import { GRAPH_TOKENS } from '../graph/tokens';
import type { PulseHold } from './GraphPane';

type Latest = { focusId: string | null; reducedMotion: boolean; pulseHold: PulseHold };

export type FocusPulse = {
  /** 注目の印を付け直し、脈打つかを決める。redrawn は図を作り直した直後か */
  syncFocus: (redrawn: boolean) => void;
  /** 新しい待ちが始まっていれば、押す前の注目の点と線の組を覚える（注目の点を書き換える前に呼ぶ） */
  noteHold: () => void;
  /** 動いている脈打ちを止める */
  haltPulse: () => void;
  /** 部品を外す時の片付け */
  reset: () => void;
};

export function useFocusPulse(cyRef: RefObject<Core | null>, latest: RefObject<Latest>): FocusPulse {
  // 前の注目の点と、その注目の線の id の組（取り直しの後に「増えたか」を比べる。§11.4）
  const prevFocus = useRef<string | null>(null);
  const prevFocusEdges = useRef<ReadonlySet<string>>(new Set());
  const stopPulse = useRef<(() => void) | null>(null);
  // 待っている脈打ち: どの取り直しか（token）と、そのきっかけが始まった時の注目の点・注目の線の組
  const heldPulse = useRef<{ token: number; before: string | null; beforeEdges: ReadonlySet<string> } | null>(null);
  // 使った取り直しの番号（同じ取り直しの結果で2回脈打たない。大きさの変化の作り直しなど）
  const usedRelease = useRef(0);

  const haltPulse = useCallback(() => {
    stopPulse.current?.();
    stopPulse.current = null;
  }, []);

  const noteHold = useCallback(() => {
    const hold = latest.current.pulseHold;
    if (hold.mode === 'hold' && heldPulse.current?.token !== hold.token) {
      heldPulse.current = { token: hold.token, before: prevFocus.current, beforeEdges: prevFocusEdges.current };
    }
  }, [latest]);

  /** 注目の印を付け、付けた注目の線の id の組を覚える */
  const markFocus = useCallback((cy: Core, id: string | null) => {
    applyFocus(cy, id);
    prevFocus.current = id;
    prevFocusEdges.current = new Set(cy.edges(`.${FOCUS_EDGE_CLASS}`).map((edge) => edge.id()));
  }, []);

  const syncFocus = useCallback(
    (redrawn: boolean) => {
      const cy = cyRef.current;
      if (!cy) return;
      const { focusId: id, reducedMotion: reduced, pulseHold: hold } = latest.current;
      noteHold();
      if (hold.mode === 'hold') {
        // 取り直しを待つ間は、注目の印だけ付け直して脈打ちは始めない
        // （始めると古い図の線が一瞬動いて、取り直しの作り直しで止まる。graph-style.md §11.3）
        if (redrawn || id !== prevFocus.current) haltPulse();
        markFocus(cy, id);
        return;
      }
      // 待ちは、その取り直しの成功で作り直した時に1回だけ使う。捨てられた待ち（ほかの選択・中心の切り替え・失敗）もここで片付ける
      const noted = heldPulse.current;
      heldPulse.current = null;
      const fresh = hold.mode === 'release' && redrawn && usedRelease.current !== hold.token;
      // その取り直しの待ちを覚えていない時（待ちと応答が1回の描画にまとまった時）は、今見えている図（作り直す前）が
      // きっかけの時の図なので、その注目の点と線の組と比べる（§15.2 の「今見えている図から数え直す」と同じ）
      const held = !fresh
        ? null
        : noted !== null && noted.token === hold.token
          ? noted
          : { token: hold.token, before: prevFocus.current, beforeEdges: prevFocusEdges.current };
      if (fresh) usedRelease.current = hold.token;
      // 作り直した図では、きっかけが始まった時の注目の点と比べる（待つ間に注目の点を書き換えているため）
      const changed = held !== null ? id !== held.before : id !== prevFocus.current;
      if (redrawn || changed) haltPulse();
      markFocus(cy, id);
      // 取り直しでは、同じ注目の点でも注目の線の組が増えたら脈打つ（新しい線を見せる。§15.1）。
      // 減っただけ・変わらない時と、ただの作り直し（大きさの変化）では脈打たない
      const grew = held !== null && !changed && focusEdgesGrew(held.beforeEdges, prevFocusEdges.current);
      if (!(changed || grew) || id === null) return;
      stopPulse.current = startFocusPulse(
        cy,
        { reducedMotion: reduced, cycleMs: GRAPH_TOKENS.highlightPulseMs, count: GRAPH_TOKENS.highlightPulseCount },
        // テストの偽の時計で数えられるよう、呼ぶ時点の setTimeout を使う
        { set: (fn, ms) => setTimeout(fn, ms), clear: (h) => clearTimeout(h) },
      );
    },
    [cyRef, latest, haltPulse, noteHold, markFocus],
  );

  const reset = useCallback(() => {
    haltPulse();
    prevFocus.current = null;
    prevFocusEdges.current = new Set();
    heldPulse.current = null;
    usedRelease.current = 0;
  }, [haltPulse]);

  return { syncFocus, noteHold, haltPulse, reset };
}
