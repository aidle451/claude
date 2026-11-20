// 同心円のキャンバス（graph.md §2.3、graph-style.md §4・§9・§12〜§15）。
// Cytoscape.js は入れ物ごとに1回だけ作り、network が変わるたびに要素を差し替える（React の再描画で作り直さない）。
// 入れ物の中には Cytoscape.js が作る要素以外を置かない（React の子を入れない）。
// 探した候補の印・名前の間引き・選択の枠はクラスの付け外しだけで替え、図を作り直さない（拡大・位置・脈打ちを保つ）。
// 注目の線の脈打ちは useFocusPulse に分けた: 注目の点が変わった時のほか、自分の操作による取り直しで注目の線が増えた時も始める
// （graph-style.md §15.1）。待ちの間に別のきっかけが来たら、待ちを捨てて後のきっかけで決める（§15.2）。
// スマホでは、図が見えていない間は脈打たず見えた時に脈打つ（§15.5）。詳細シートに隠れた選んだ点と中心は、
// シートを開いた時などに見える所へずらす（§15.6。量は純関数 revealPan が決める）。
// 図の表示（同心円・ネットワーク）の切り替えも図を作り直さず、点の位置・z・labelRoom と輪の目安だけを替えて最初の表示にする
// （graph-style.md §18.1。脈打ち・選択・候補の印はそのまま）。ネットワークの配置は応答ごとに1回だけ計算して覚える
import type { Network } from '@scb/shared';
import type { Core, CytoscapeOptions, ElementDefinition, StylesheetJson } from 'cytoscape';
import { type RefObject, useCallback, useEffect, useRef } from 'react';
import { createCy } from '../graph/createCy';
import { toGraphElements } from '../graph/elements';
import { toGroupElements } from '../graph/group-elements';
import { applyLabelPlacement, applyLabelScale } from '../graph/labels';
import { ringGuideElements } from '../graph/layout';
import { applyMatch } from '../graph/match';
import { type NetPoint, networkPositions } from '../graph/network-layout';
import { revealPan } from '../graph/reveal';
import { type GraphScale, closeScale, graphScale, sameScale, viewportFor } from '../graph/scale';
import { applySelection } from '../graph/selection';
import { buildGraphStyle } from '../graph/style';
import { GRAPH_TOKENS } from '../graph/tokens';
import { type GraphView, type NodeLayout, networkLayout } from '../graph/view-layout';
import { useReducedMotion } from '../hooks/useReducedMotion';
import type { PulseHold } from './GraphPane';
import type { SheetSize } from './mobile-nav';
import { useFocusPulse } from './useFocusPulse';

/** キャンバスの大きさが変わってから描き直すまでの待ち（止まってから1回だけ描き直す。graph.md §5） */
const RESIZE_SETTLE_MS = 200;
/**
 * 拡大・縮小の後に名前を当て直すまでの待ち（1フレーム。graph-style.md §13.2）。
 * ピンチの間に何度も当て直さないため。requestAnimationFrame でなく時計を使うのは、テストの偽の時計で進められるようにするため
 */
const FRAME_MS = 16;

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

/** 探した候補（graph-style.md §12・search.md §9）。order は探した結果の並び（名前の間引きの段3 の順） */
export type MatchSets = {
  peerIds: ReadonlySet<string>;
  groupIds: ReadonlySet<string>;
  order: readonly string[];
};

export const NO_MATCH: MatchSets = { peerIds: new Set(), groupIds: new Set(), order: [] };

/**
 * ネットワーク表示の配置（応答ごとに1回。network.md §13.3 の 7）。同じ応答の物なら計算し直さない。
 * 応答が替わった時（取り直し・中心の切り替え）は新しい応答で計算し、前の位置は使わない
 */
const NETWORK_POSITIONS = new WeakMap<Network, Map<string, NetPoint>>();

function cachedNetworkPositions(network: Network): Map<string, NetPoint> {
  let positions = NETWORK_POSITIONS.get(network);
  if (positions === undefined) {
    positions = networkPositions(network);
    NETWORK_POSITIONS.set(network, positions);
  }
  return positions;
}

type NodeDefinition = { data: { id: string }; position: { x: number; y: number } };

/** 要素の定義に表示ごとの値（位置・z・labelRoom）を当てた写し */
function withLayout<T extends NodeDefinition>(node: T, layout: ReadonlyMap<string, NodeLayout>): T {
  const l = layout.get(node.data.id);
  if (!l) return node;
  const data = { ...node.data, z: l.z, ...(l.labelRoom === undefined ? {} : { labelRoom: l.labelRoom }) };
  return { ...node, data, position: { x: l.x, y: l.y } };
}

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

/** 見えている所（キャンバスの左上を 0 にした画面の px） */
type Area = { top: number; bottom: number; left: number; right: number };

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
  const latest = useRef({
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
  });
  useEffect(() => {
    latest.current = {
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
  });
  const pulse = useFocusPulse(cyRef, latest);
  const { syncFocus, becameVisible, noteHold, haltPulse } = pulse;
  const resetPulse = pulse.reset;
  // 最後に描いた図の中心（中心の切り替えの作り直しかを見分ける。見えていない間の脈打ちの印を捨てるため。§15.5）
  const drawnCenter = useRef<string | null>(null);
  // シートに隠れた点をずらせなかった（見えている所が狭すぎた）印。利用者が図を動かした・別の点を選んだ・閉じた時に呼んだで消す（§15.6）
  const revealSkipped = useRef(false);
  // 前にずらした後に利用者が図を動かした印。シートの上端が動いただけの時は、これが立っていればずらさない
  // （利用者が見ている所を中身の伸び縮みで動かさない。§15.6 の表の最後の行）。表のほかの行で呼んだ時に下ろす
  const userMoved = useRef(false);

  /**
   * 選んだ点と中心を、見えている所に入るまでずらす（graph-style.md §15.6）。withSheet が false なら、キャンバス全体を見えている所にする
   * （閉じた時）。拡大率は変えず、図も作り直さない。選んだ点が図にいない時は何もしない
   */
  const reveal = useCallback((withSheet: boolean) => {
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
  }, []);

  /** シートが開いて見えている時だけ、シートより上へずらす */
  const revealIfSheet = useCallback(() => {
    const { visible: shown, sheet: size } = latest.current;
    if (shown && size !== 'closed') reveal(true);
  }, [reveal]);

  // 最後に描いた時のキャンバスの大きさと、その時の縮尺。ResizeObserver は見始めた直後に必ず1回知らせるので、
  // 大きさが変わっていない知らせで作り直さないために覚えておく。縮尺は大きさが少し変わった時に作り直すかを決めるのに使う（§15.3）
  const drawnSize = useRef<{ width: number; height: number } | null>(null);
  const drawnScale = useRef<GraphScale | null>(null);
  // 今の図の表示と、同心円の位置・z・labelRoom（ネットワークから同心円に戻す時に使う。作り直した時の縮尺の値。§18.1）
  const drawnView = useRef<GraphView>('concentric');
  const concentricLayout = useRef<Map<string, NodeLayout> | null>(null);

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
    drawnView.current = shownView;
    concentricLayout.current = null;
    cy.batch(() => {
      cy.elements().remove();
      if (net) {
        // 要素の data は表示によらず同じ（S2-3-23）なので、いつも同心円で作り、ネットワーク表示なら位置・z・labelRoom だけを替える。
        // 同心円の値は、ネットワークから同心円に戻す時のために覚えておく
        const el = toGraphElements(net, self, scale);
        // ピアグループは人の位置と名前を避けて置くので、人の要素を作った後に作る（graph-style.md §2.1・§14）
        const groups = toGroupElements(net, el.nodes, scale, { width, height });
        concentricLayout.current = new Map<string, NodeLayout>([
          ...el.nodes.map((n) => [n.data.id, { ...n.position, z: n.data.z }] as const),
          ...groups.nodes.map((n) => [n.data.id, { ...n.position, z: n.data.z, labelRoom: n.data.labelRoom }] as const),
        ]);
        const netLayout = shownView === 'network' ? networkLayout(net, cachedNetworkPositions(net), self, scale) : null;
        const place = <T extends NodeDefinition>(list: T[]): T[] =>
          netLayout ? list.map((n) => withLayout(n, netLayout)) : list;
        cy.add([
          // 輪の目安は同心円だけ（ネットワーク表示では要素を作らない。§18.5）
          ...(netLayout ? [] : ringGuideElements(scale)),
          ...place(el.nodes),
          ...el.edges,
          ...place(groups.nodes),
          ...groups.edges,
        ] as ElementDefinition[]);
      }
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
  }, [rematch, syncFocus, revealIfSheet]);

  /**
   * 図の表示を切り替える（graph-style.md §18.1）。作り直さず、今ある点の位置・z・labelRoom を書き換え、輪の目安を出し入れし、
   * その表示の最初の表示にしてから名前の間引きをやり直す。スマホで詳細シートが開いていれば、その後に選んだ点と中心をずらす（§18.7）
   */
  const switchView = useCallback(
    (next: GraphView) => {
      if (drawnView.current === next) return;
      drawnView.current = next;
      const cy = cyRef.current;
      const container = containerRef.current;
      const scale = drawnScale.current;
      const { network: net, selfId: self } = latest.current;
      // 図が無い間（読み込み中・エラー）は何もしない。届いた時に draw が選ばれている表示で描く（S2-3-28）
      if (!cy || !container || !scale || !net) return;
      const layout =
        next === 'network' ? networkLayout(net, cachedNetworkPositions(net), self, scale) : concentricLayout.current;
      if (!layout) return;
      cy.batch(() => {
        cy.nodes('.ring-guide').remove();
        cy.nodes().forEach((n) => {
          const l = layout.get(n.id());
          if (!l) return;
          n.position({ x: l.x, y: l.y });
          n.data('z', l.z);
          if (l.labelRoom !== undefined) n.data('labelRoom', l.labelRoom);
        });
        if (next === 'concentric') cy.add(ringGuideElements(scale) as ElementDefinition[]);
      });
      // 位置と最初の表示を先に当ててから間引く（名前の箱の大きさは拡大率で決まる）
      cy.viewport(viewportFor(container.clientWidth, container.clientHeight, scale));
      cy.style().update();
      relabel();
      revealIfSheet();
    },
    [relabel, revealIfSheet],
  );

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
    // ピンチ・ホイール・ボタンでの拡大縮小のたびに、次のフレームで名前の大きさと出方を当て直す（§13.2）。
    // 移動（pan）では当て直さない（結果が変わらない）
    // 続けて起きた時は待ちを置き直す（止まってから1回。待ちが残ったまま次の zoom を捨てることが無いように）
    let frame: ReturnType<typeof setTimeout> | undefined;
    // 利用者が図を動かした（指・マウスで送る・拡大する）。プログラムからの pan・zoom ではこれらは出ない（§15.6）
    cy.on('dragpan pinchzoom scrollzoom', () => {
      revealSkipped.current = false;
      userMoved.current = true;
    });
    cy.on('zoom', () => {
      clearTimeout(frame);
      frame = setTimeout(() => {
        frame = undefined;
        if (!cy.destroyed()) applyLabelScale(cy);
      }, FRAME_MS);
    });
    cyRef.current = cy;
    controlRef.current = {
      resetView: () => {
        const c = containerRef.current;
        if (!c) return;
        const now = graphScale(c.clientWidth, c.clientHeight);
        // 今の図を作った時の縮尺と違えば作り直して最初の表示にする。同じなら表示だけ戻す（脈打ちも止めない。§15.3）
        if (drawnScale.current && !sameScale(drawnScale.current, now)) {
          cy.resize();
          draw();
          return;
        }
        cy.viewport(viewportFor(c.clientWidth, c.clientHeight, now));
        applyLabelScale(cy);
        revealIfSheet();
      },
    };

    // jsdom には ResizeObserver が無い。無い時は最初の大きさのままにする（graph-style.md §9）
    let observer: ResizeObserver | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        clearTimeout(timer);
        timer = setTimeout(resized, RESIZE_SETTLE_MS);
      });
      observer.observe(container);
    }
    return () => {
      observer?.disconnect();
      clearTimeout(timer);
      clearTimeout(frame);
      // 部品を外す時は脈打ちの時計を止める（壊した Cytoscape.js にクラスを付け外ししない）
      resetPulse();
      drawnSize.current = null;
      drawnScale.current = null;
      concentricLayout.current = null;
      drawnCenter.current = null;
      revealSkipped.current = false;
      userMoved.current = false;
      controlRef.current = null;
      cy.destroy();
      cyRef.current = null;
    };
  }, [controlRef, draw, resized, resetPulse, revealIfSheet]);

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

  // 詳細シートを開いた・高さを替えた・閉じた時（§15.6 の「呼ぶ時」）。閉じた時は、前にずらせなかった時だけキャンバス全体で入れる
  const lastSheet = useRef<SheetSize>(sheet);
  useEffect(() => {
    const before = lastSheet.current;
    lastSheet.current = sheet;
    if (before === sheet || !latest.current.visible) return;
    if (sheet !== 'closed') {
      reveal(true);
      return;
    }
    if (revealSkipped.current) reveal(false);
    revealSkipped.current = false;
  }, [sheet, reveal]);

  // シートが開いたまま別の点を選んだ時も入れる（§15.6）
  useEffect(() => {
    revealIfSheet();
  }, [selectedId, revealIfSheet]);

  // シートが開いたまま上端が動いた時（詳細が届いて伸びた・欄が増えた減った・窓の大きさが変わった）は、
  // 前に呼んだ後に利用者が図を動かしていなければ、動いた後の見えている所で入れ直す（§15.6 の表の最後の行）
  const lastSheetMoved = useRef(sheetMoved);
  useEffect(() => {
    if (lastSheetMoved.current === sheetMoved) return;
    lastSheetMoved.current = sheetMoved;
    if (!userMoved.current) revealIfSheet();
  }, [sheetMoved, revealIfSheet]);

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
