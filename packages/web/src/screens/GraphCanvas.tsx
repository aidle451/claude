// 同心円のキャンバス（graph.md §2.3、graph-style.md §4・§9・§12〜§15）。
// Cytoscape.js は入れ物ごとに1回だけ作り、network が変わるたびに要素を差し替える（React の再描画で作り直さない）。
// 入れ物の中には Cytoscape.js が作る要素以外を置かない（React の子を入れない）。
// 探した候補の印・名前の間引き・選択の枠はクラスの付け外しだけで替え、図を作り直さない（拡大・位置・脈打ちを保つ）。
// 受け持ちごとに分けた（Sprint 7 T7-1）: Cytoscape.js の作成と破棄は useCyInstance、表示（同心円・ネットワーク）ごとの位置の作りと
// 切り替えは useViewLayout（§18.1・§18.5）、詳細シートに隠れた点のずらしは useSheetReveal（§15.6・§18.7）、
// 注目の線の脈打ちは useFocusPulse（§11・§15.1・§15.2・§15.5）。この部品は図を作る・大きさの変化・選択・候補の印をつなぐ
import type { Network } from '@scb/shared';
import type { Core, StylesheetJson } from 'cytoscape';
import { type RefObject, useCallback, useEffect, useRef } from 'react';
import { applyLabelPlacement } from '../graph/labels';
import { applyMatch } from '../graph/match';
import { type GraphScale, closeScale, graphScale, viewportFor } from '../graph/scale';
import { applySelection } from '../graph/selection';
import { buildGraphStyle } from '../graph/style';
import { GRAPH_TOKENS } from '../graph/tokens';
import type { GraphView } from '../graph/view-layout';
import { useReducedMotion } from '../hooks/useReducedMotion';
import type { PulseHold } from './GraphPane';
import type { SheetSize } from './mobile-nav';
import { useFocusPulse } from './useFocusPulse';
import { useCyInstance } from './graph-canvas/useCyInstance';
import { useSheetReveal, useSheetRevealEffects } from './graph-canvas/useSheetReveal';
import { useViewLayout } from './graph-canvas/useViewLayout';

export type GraphCanvasControl = { resetView: () => void };

/** 探した候補（graph-style.md §12・search.md §9）。order は探した結果の並び（名前の間引きの段3 の順） */
export type MatchSets = {
  peerIds: ReadonlySet<string>;
  groupIds: ReadonlySet<string>;
  order: readonly string[];
};

export const NO_MATCH: MatchSets = { peerIds: new Set(), groupIds: new Set(), order: [] };

type Props = {
  /** 描く図。読み込み中・エラーの時は null（前の図を消す） */
  network: Network | null;
  selfId: string;
  selectedId: string | null;
  /** 注目の点（線を目立たせる点。graph-style.md §11.1）。図が無ければ null */
  focusId: string | null;
  /** 脈打ちを取り直しの成功まで待つ印（graph-style.md §15.1） */
  pulseHold: PulseHold;
  /** 探した候補（無ければ空の集合） */
  match: MatchSets;
  label: string;
  /** 人またはピアグループのノードを押した */
  onSelect: (kind: 'peer' | 'group', id: string, name: string) => void;
  /** 「全体を表示」の操作をツールバーから呼ぶための口 */
  controlRef: RefObject<GraphCanvasControl | null>;
  /** 図が見えているか（PC か、スマホで「つながり」のタブ。見えていない間は脈打たない。graph-style.md §15.5） */
  visible?: boolean;
  /** スマホの詳細シートの高さ（PC・閉じている時は closed。graph-style.md §15.6） */
  sheet?: SheetSize;
  /** 詳細シートの画面での位置を測る（見えている所はキャンバスのうちシートより上。測れなければ null） */
  measureSheet?: () => DOMRect | null;
  /** シートの上端が動くたびに1つ増える数（読み込み中の短いシートに詳細が届いて伸びた時など。§15.6 の表の最後の行） */
  sheetMoved?: number;
  /** 図の表示（graph.md §11。読み込み中に替えても、届いた時に選ばれている表示で描く） */
  view?: GraphView;
};

export function GraphCanvas({
  network,
  selfId,
  selectedId,
  focusId,
  pulseHold,
  match,
  label,
  onSelect,
  controlRef,
  visible = true,
  sheet = 'closed',
  measureSheet,
  sheetMoved = 0,
  view = 'concentric',
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const cyRef = useRef<Core | null>(null);
  // Cytoscape.js のイベントから最新の値を読むため ref に写す（イベントを付け直さずに済ませる）
  const reducedMotion = useReducedMotion();
  const now = {
    network,
    selfId,
    selectedId,
    focusId,
    pulseHold,
    match,
    onSelect,
    reducedMotion,
    visible,
    sheet,
    measureSheet,
    view,
  };
  const latest = useRef(now);
  useEffect(() => {
    latest.current = now;
  });
  const pulse = useFocusPulse(cyRef, latest);
  const { syncFocus, becameVisible, noteHold, haltPulse } = pulse;
  const resetPulse = pulse.reset;
  const sheetReveal = useSheetReveal(cyRef, containerRef, latest);
  const { revealIfSheet, noteUserMoved } = sheetReveal;
  const resetReveal = sheetReveal.reset;
  // 最後に描いた図の中心（中心の切り替えの作り直しかを見分ける。見えていない間の脈打ちの印を捨てるため。§15.5）
  const drawnCenter = useRef<string | null>(null);
  // 最後に描いた時のキャンバスの大きさと、その時の縮尺。ResizeObserver は見始めた直後に必ず1回知らせるので、
  // 大きさが変わっていない知らせで作り直さないために覚えておく。縮尺は大きさが少し変わった時に作り直すかを決めるのに使う（§15.3）
  const drawnSize = useRef<{ width: number; height: number } | null>(null);
  const drawnScale = useRef<GraphScale | null>(null);

  /** 名前の間引きを今の拡大率・選択・候補でやり直す（graph-style.md §13.5） */
  const relabel = useCallback(() => {
    const cy = cyRef.current;
    if (!cy) return;
    const { network: net, selfId: self, selectedId: selected, match: m } = latest.current;
    applyLabelPlacement(cy, {
      selectedId: selected,
      selfId: self,
      centerId: net?.center ?? self,
      peerMatch: m.peerIds,
      groupMatch: m.groupIds,
      matchOrder: m.order,
    });
  }, []);

  /** 候補の印を付け直し、名前の間引きをやり直す（graph-style.md §12.3） */
  const rematch = useCallback(() => {
    const cy = cyRef.current;
    if (!cy) return;
    const { selfId: self, match: m } = latest.current;
    applyMatch(cy, m.peerIds, m.groupIds, self);
    relabel();
  }, [relabel]);

  const viewLayout = useViewLayout(cyRef, containerRef, latest, drawnScale, relabel, revealIfSheet);
  const { elementsFor, switchView } = viewLayout;
  const resetView = viewLayout.reset;

  /** 今の大きさで縮尺を求め、要素・スタイル・表示を作り直す（最初の表示に戻す） */
  const draw = useCallback(() => {
    const cy = cyRef.current;
    const container = containerRef.current;
    if (!cy || !container) return;
    const { network: net, selfId: self, selectedId: selected, view: shownView } = latest.current;
    const width = container.clientWidth;
    const height = container.clientHeight;
    const scale = graphScale(width, height);
    drawnSize.current = { width, height };
    drawnScale.current = scale;
    cy.batch(() => {
      cy.elements().remove();
      const elements = elementsFor(net, self, scale, { width, height }, shownView);
      if (elements.length > 0) cy.add(elements);
    });
    cy.layout({ name: 'preset', fit: false, animate: false }).run();
    cy.viewport(viewportFor(width, height, scale));
    // 名前の大きさ（拡大率の関数）を新しい拡大率で当てる
    cy.style().update();
    applySelection(cy, selected);
    rematch();
    // 中心の切り替えの作り直しか（読み込み中の空の図をはさんでも、前に描いた中心と比べる）
    const center = net?.center ?? null;
    const centerChanged = center !== null && drawnCenter.current !== null && drawnCenter.current !== center;
    if (center !== null) drawnCenter.current = center;
    syncFocus(true, { centerChanged });
    // シートが開いたまま図を作り直した時は、作り直した後の位置でずらす（§15.6 の「呼ぶ時」）
    revealIfSheet();
  }, [elementsFor, rematch, syncFocus, revealIfSheet]);

  /**
   * キャンバスの大きさが変わった（止まってから 200ms 後）。縮尺の差が小さければ作り直さず、大きさだけ合わせて
   * 見えていた真ん中を新しい真ん中へずらす（拡大・位置・選択・注目の線・脈打ち・候補の印を保つ。graph-style.md §15.3）
   */
  const resized = useCallback(() => {
    const cy = cyRef.current;
    const container = containerRef.current;
    if (!cy || !container) return;
    const last = drawnSize.current;
    const width = container.clientWidth;
    const height = container.clientHeight;
    if (last && last.width === width && last.height === height) return;
    const before = drawnScale.current;
    cy.resize();
    // 大きさが取れずに仮の縮尺で描いていた時（幅か高さが 0）は、差によらず作り直す
    const measured = last !== null && last.width > 0 && last.height > 0;
    if (measured && before && closeScale(before, graphScale(width, height))) {
      const pan = cy.pan();
      cy.pan({ x: pan.x + (width - last!.width) / 2, y: pan.y + (height - last!.height) / 2 });
      drawnSize.current = { width, height };
      return;
    }
    draw();
  }, [draw]);

  /** 部品を外す時の片付け（壊した Cytoscape.js にクラスを付け外ししない・次に作った図に前の値を持ち込まない） */
  const cleanup = useCallback(() => {
    resetPulse();
    drawnSize.current = null;
    drawnScale.current = null;
    resetView();
    drawnCenter.current = null;
    resetReveal();
  }, [resetPulse, resetView, resetReveal]);

  useCyInstance({
    containerRef,
    cyRef,
    latest,
    controlRef,
    drawnScaleRef: drawnScale,
    draw,
    resized,
    revealIfSheet,
    noteUserMoved,
    cleanup,
  });

  // 図が変わった時（初回・中心の切り替え・再読み込み）は作り直し、選択の枠も付け直す
  useEffect(() => {
    draw();
  }, [network, selfId, draw]);

  // 図の表示が替わった時は作り直さずに位置だけ替える（作り直した時は draw が今の表示で描いているので、ここでは何もしない）
  useEffect(() => {
    switchView(view);
  }, [view, switchView]);

  // 取り直しの待ちが始まった時は、注目の点が変わらなくても押す前の注目の点を覚える（今の図にいない人を選んだ時など）。
  // 注目の点が同じ描画で変わる時は syncFocus の中で先に覚えるので、どちらが先に走っても押す前の点になる
  useEffect(() => {
    noteHold();
  }, [pulseHold, noteHold]);

  // 選択だけが変わった時は枠の付け外しと名前の間引き（段0 が替わる）だけ行う（拡大・移動の状態を保つ）
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;
    applySelection(cy, selectedId);
    relabel();
  }, [selectedId, relabel]);

  // 候補が替わった時は印の付け外しと名前の間引きだけ行う（作り直さない。graph-style.md §12.3）
  useEffect(() => {
    rematch();
  }, [match, rematch]);

  // 注目の点だけが変わった時は線の印を付け直し、脈打ちを始め直す（図は作り直さない）
  useEffect(() => {
    syncFocus(false);
  }, [focusId, syncFocus]);

  // 図が見えるようになった時、見えたら脈打つ印があれば脈打つ（§15.5）。注目の点の替わり目の後に置き、同じ描画で
  // 別の点を選んでいた時は、その選択の決まりの脈打ちを先に始めて印を捨てさせる
  useEffect(() => {
    if (visible) becameVisible();
  }, [visible, becameVisible]);

  // 詳細シートを開いた・高さを替えた・閉じた時、開いたまま別の点を選んだ時、開いたまま上端が動いた時（§15.6 の「呼ぶ時」）
  useSheetRevealEffects(sheetReveal, sheet, selectedId, sheetMoved);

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
