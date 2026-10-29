// 同心円のキャンバス（graph.md §2.3、graph-style.md §4・§9）。
// Cytoscape.js は入れ物ごとに1回だけ作り、network が変わるたびに要素を差し替える（React の再描画で作り直さない）。
// 入れ物の中には Cytoscape.js が作る要素以外を置かない（React の子を入れない）
import type { Network } from '@scb/shared';
import type { Core, CytoscapeOptions, ElementDefinition, StylesheetJson } from 'cytoscape';
import { type RefObject, useCallback, useEffect, useRef } from 'react';
import { createCy } from '../graph/createCy';
import { applyFocus, FOCUS_EDGE_CLASS, focusEdgesGrew, startFocusPulse } from '../graph/focus';
import { toGraphElements } from '../graph/elements';
import { toGroupElements } from '../graph/group-elements';
import { type LabelVisibility, applyLabelVisibility, labelVisibility } from '../graph/labels';
import { ringGuideElements } from '../graph/layout';
import { graphScale, viewportFor } from '../graph/scale';
import { applySelection } from '../graph/selection';
import { buildGraphStyle } from '../graph/style';
import { GRAPH_TOKENS } from '../graph/tokens';
import { useReducedMotion } from '../hooks/useReducedMotion';
import type { PulseHold } from './GraphPane';

/** キャンバスの大きさが変わってから描き直すまでの待ち（止まってから1回だけ描き直す。graph.md §5） */
const RESIZE_SETTLE_MS = 200;

// 選択はアプリが持つ（autounselectify）。ノードのドラッグはリングの位置の意味を崩すので禁止する（graph.md §2.3）
const CY_SETTINGS: CytoscapeOptions = {
  autounselectify: true,
  autoungrabify: true,
  boxSelectionEnabled: false,
  // 描画なし（テスト）でもスタイルを計算する（注目の線の太さ・動きの長さを確かめるため。ブラウザでは既定で有効）
  styleEnabled: true,
  minZoom: 0.3,
  maxZoom: 3,
};

export type GraphCanvasControl = { resetView: () => void };

type Props = {
  /** 描く図。読み込み中・エラーの時は null（前の図を消す） */
  network: Network | null;
  selfId: string;
  selectedId: string | null;
  /** 注目の点（線を目立たせる点。graph-style.md §11.1）。図が無ければ null */
  focusId: string | null;
  /** 脈打ちを取り直しの成功まで待つ印（成立のお知らせの「見る」。graph-style.md §11.3） */
  pulseHold: PulseHold;
  label: string;
  /** 人またはピアグループのノードを押した */
  onSelect: (kind: 'peer' | 'group', id: string, name: string) => void;
  /** 「全体を表示」の操作をツールバーから呼ぶための口 */
  controlRef: RefObject<GraphCanvasControl | null>;
};

export function GraphCanvas({ network, selfId, selectedId, focusId, pulseHold, label, onSelect, controlRef }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const cyRef = useRef<Core | null>(null);
  // Cytoscape.js のイベントから最新の値を読むため ref に写す（イベントを付け直さずに済ませる）
  const reducedMotion = useReducedMotion();
  const latest = useRef({ network, selfId, selectedId, focusId, pulseHold, onSelect, reducedMotion });
  useEffect(() => {
    latest.current = { network, selfId, selectedId, focusId, pulseHold, onSelect, reducedMotion };
  });
  // 前の注目の点と、動いている脈打ちを止める関数（graph-style.md §11.3。注目の点が変わった時だけ始める）
  const prevFocus = useRef<string | null>(null);
  // 前の注目の線の id の組（「見る」の取り直しで同じ注目の点のまま線が増えたかを比べる。graph-style.md §11.3・§11.4）
  const prevFocusEdges = useRef<ReadonlySet<string>>(new Set());
  const stopPulse = useRef<(() => void) | null>(null);

  // 待っている脈打ち: どの「見る」か（token）と、その「見る」を押す前の注目の点・注目の線の id の組（graph-style.md §11.4）
  const heldPulse = useRef<{ token: number; before: string | null; beforeEdges: ReadonlySet<string> } | null>(null);

  const haltPulse = useCallback(() => {
    stopPulse.current?.();
    stopPulse.current = null;
  }, []);

  /** 新しい「見る」の待ちが始まっていれば、押す前の注目の点と線の組を覚える（注目の点を書き換える前に呼ぶ） */
  const noteHold = useCallback(() => {
    const hold = latest.current.pulseHold;
    if (hold.mode === 'hold' && heldPulse.current?.token !== hold.token) {
      heldPulse.current = { token: hold.token, before: prevFocus.current, beforeEdges: prevFocusEdges.current };
    }
  }, []);

  /** 注目の印を付け、付けた注目の線の id の組を覚える（次の「見る」で押す前の組として使う） */
  const markFocus = useCallback((cy: Core, id: string | null) => {
    applyFocus(cy, id);
    prevFocus.current = id;
    prevFocusEdges.current = new Set(cy.edges(`.${FOCUS_EDGE_CLASS}`).map((edge) => edge.id()));
  }, []);

  /**
   * 注目の線の印を付け直す。注目の点が前と変わった時だけ脈打ちを始める（同じ点のままの静かな取り直し・作り直しでは始めない）。
   * 図を作り直した時（redrawn）は、同じ点のままでも前の動きを止める（+2 のまま残る）
   */
  const syncFocus = useCallback(
    (redrawn: boolean) => {
      const cy = cyRef.current;
      if (!cy) return;
      const { focusId: id, reducedMotion: reduced, pulseHold: hold } = latest.current;
      noteHold();
      if (hold.mode === 'hold') {
        // 成立のお知らせの「見る」の取り直しを待つ間は、注目の印だけ付け直して脈打ちは始めない
        // （始めると古い図の線が一瞬動いて、取り直しの作り直しで止まる。graph-style.md §11.3）
        if (redrawn || id !== prevFocus.current) haltPulse();
        markFocus(cy, id);
        return;
      }
      // 待ちは、その「見る」の取り直しの成功で作り直した時に1回だけ使う。捨てられた待ち（ほかの選択・中心の切り替え・失敗）も
      // ここで片付ける
      const held = heldPulse.current;
      heldPulse.current = null;
      const released = held !== null && hold.mode === 'release' && redrawn && held.token === hold.token;
      // 作り直した図では、押す前の注目の点と比べる（待つ間に注目の点を書き換えているため）
      const changed = released ? id !== held.before : id !== prevFocus.current;
      if (redrawn || changed) haltPulse();
      markFocus(cy, id);
      // 「見る」の取り直しに限り、同じ注目の点でも注目の線の組が増えたら脈打つ（新しい線を見せる。ユーザー決定 2026-10-29）。
      // 減っただけ・変わらない時と、ほかのきっかけの取り直しでは脈打たない（§11.3・§11.6）
      const grew = released && !changed && focusEdgesGrew(held.beforeEdges, prevFocusEdges.current);
      if (!(changed || grew) || id === null) return;
      stopPulse.current = startFocusPulse(
        cy,
        { reducedMotion: reduced, cycleMs: GRAPH_TOKENS.highlightPulseMs, count: GRAPH_TOKENS.highlightPulseCount },
        // テストの偽の時計で数えられるよう、呼ぶ時点の setTimeout を使う
        { set: (fn, ms) => setTimeout(fn, ms), clear: (h) => clearTimeout(h) },
      );
    },
    [haltPulse, noteHold, markFocus],
  );
  // 最後に描いた時のキャンバスの大きさ。ResizeObserver は見始めた直後に必ず1回知らせるので、
  // 大きさが変わっていない知らせで作り直して最初の脈打ちを止めないために覚えておく（graph-style.md §11.3）
  const drawnSize = useRef<{ width: number; height: number } | null>(null);
  // 名前の出し分けに使う縦の縮尺（今の図を作った時の値）と、前回付けた出し分け（ピンチ中の無駄な付け直しを省く）
  const labelState = useRef<{ ringScale: number; vis: LabelVisibility | null }>({
    ringScale: graphScale(0, 0).ringY,
    vis: null,
  });

  /** 今の拡大率で名前の出し分けのクラスを付ける。要素を作り直した時は前回の値によらず必ず付ける */
  const refreshLabels = useCallback((force: boolean) => {
    const cy = cyRef.current;
    if (!cy) return;
    const state = labelState.current;
    const next = labelVisibility(state.ringScale, cy.zoom());
    if (!force && state.vis && state.vis.main === next.main && state.vis.sub === next.sub) return;
    state.vis = applyLabelVisibility(cy, state.ringScale);
  }, []);

  /** 今の大きさで縮尺を求め、要素・スタイル・表示を作り直す（最初の表示に戻す） */
  const draw = useCallback(() => {
    const cy = cyRef.current;
    const container = containerRef.current;
    if (!cy || !container) return;
    const { network: net, selfId: self, selectedId: selected } = latest.current;
    const width = container.clientWidth;
    const height = container.clientHeight;
    const scale = graphScale(width, height);
    drawnSize.current = { width, height };
    cy.batch(() => {
      cy.elements().remove();
      if (net) {
        const el = toGraphElements(net, self, scale);
        // ピアグループは人の位置と名前を避けて置くので、人の要素を作った後に作る（graph-style.md §2.1・§4.6）
        const groups = toGroupElements(net, el.nodes, scale, { width, height });
        cy.add([
          ...ringGuideElements(scale),
          ...el.nodes,
          ...el.edges,
          ...groups.nodes,
          ...groups.edges,
        ] as ElementDefinition[]);
      }
    });
    // viewport() が zoom イベントを起こすので、その前に新しい縮尺に切り替えておく
    labelState.current.ringScale = scale.ringY;
    cy.layout({ name: 'preset', fit: false, animate: false }).run();
    cy.viewport(viewportFor(width, height, scale));
    refreshLabels(true);
    applySelection(cy, selected);
    syncFocus(true);
  }, [refreshLabels, syncFocus]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const cy = createCy({
      ...CY_SETTINGS,
      container,
      elements: [],
      // スタイルは縮尺によらないので、作る時に1回だけ渡す
      style: buildGraphStyle(GRAPH_TOKENS, {
        reducedMotion: latest.current.reducedMotion,
      }) as unknown as StylesheetJson,
    });
    cy.on('tap', 'node', (evt) => {
      const node = evt.target as ReturnType<Core['getElementById']>;
      if (node.hasClass('ring-guide')) return;
      // ピアグループは中心にできないが、選ぶと詳細を開く（PG-6-23）
      const kind = node.data('isGroup') === true ? 'group' : 'peer';
      latest.current.onSelect(kind, node.id(), String(node.data('name')));
    });
    // ピンチ・ホイール・ボタンでの拡大縮小のたびに、名前の出し分けを決め直す（§6.1）
    cy.on('zoom', () => refreshLabels(false));
    cyRef.current = cy;
    controlRef.current = {
      resetView: () => {
        const c = containerRef.current;
        if (!c) return;
        cy.viewport(viewportFor(c.clientWidth, c.clientHeight, graphScale(c.clientWidth, c.clientHeight)));
        refreshLabels(false);
      },
    };

    // jsdom には ResizeObserver が無い。無い時は最初の大きさのままにする（graph-style.md §9）
    let observer: ResizeObserver | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          // 止まった時の大きさが最後に描いた時と同じなら作り直さない（拡大・位置・脈打ちをそのまま保つ）
          const last = drawnSize.current;
          if (last && last.width === container.clientWidth && last.height === container.clientHeight) return;
          cy.resize();
          draw();
        }, RESIZE_SETTLE_MS);
      });
      observer.observe(container);
    }
    return () => {
      observer?.disconnect();
      clearTimeout(timer);
      // 部品を外す時は脈打ちの時計を止める（壊した Cytoscape.js にクラスを付け外ししない）
      haltPulse();
      prevFocus.current = null;
      prevFocusEdges.current = new Set();
      heldPulse.current = null;
      drawnSize.current = null;
      controlRef.current = null;
      cy.destroy();
      cyRef.current = null;
    };
  }, [controlRef, draw, refreshLabels, haltPulse]);

  // 図が変わった時（初回・中心の切り替え・再読み込み）は作り直し、選択の枠も付け直す
  useEffect(() => {
    draw();
  }, [network, selfId, draw]);

  // 「見る」の待ちが始まった時は、注目の点が変わらなくても押す前の注目の点を覚える（今の図にいない人を選んだ時など）。
  // 注目の点が同じ描画で変わる時は syncFocus の中で先に覚えるので、どちらが先に走っても押す前の点になる
  useEffect(() => {
    noteHold();
  }, [pulseHold, noteHold]);

  // 選択だけが変わった時は枠の付け外しだけ行う（拡大・移動の状態を保つ）
  useEffect(() => {
    const cy = cyRef.current;
    if (cy) applySelection(cy, selectedId);
  }, [selectedId]);

  // 注目の点だけが変わった時は線の印を付け直し、脈打ちを始め直す（図は作り直さない）
  useEffect(() => {
    syncFocus(false);
  }, [focusId, syncFocus]);

  // 動きを減らす設定が変わったら、スタイル（太さの移り変わりの長さ）を入れ直す。減らす時は動いている途中でも止める
  const firstMotion = useRef(true);
  useEffect(() => {
    if (firstMotion.current) {
      firstMotion.current = false;
      return;
    }
    const cy = cyRef.current;
    if (!cy) return;
    cy.style(buildGraphStyle(GRAPH_TOKENS, { reducedMotion }) as unknown as StylesheetJson);
    if (reducedMotion) {
      haltPulse();
      cy.edges().removeClass('is-pulse');
    }
  }, [reducedMotion, haltPulse]);

  return <div className="graph-canvas" role="img" aria-label={label} ref={containerRef} />;
}
