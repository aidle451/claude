// 同心円のキャンバス（graph.md §2.3、graph-style.md §4・§9）。
// Cytoscape.js は入れ物ごとに1回だけ作り、network が変わるたびに要素を差し替える（React の再描画で作り直さない）。
// 入れ物の中には Cytoscape.js が作る要素以外を置かない（React の子を入れない）
import type { Network } from '@scb/shared';
import type { Core, CytoscapeOptions, ElementDefinition, StylesheetJson } from 'cytoscape';
import { type RefObject, useCallback, useEffect, useRef } from 'react';
import { createCy } from '../graph/createCy';
import { toGraphElements } from '../graph/elements';
import { toGroupElements } from '../graph/group-elements';
import { type LabelVisibility, applyLabelVisibility, labelVisibility } from '../graph/labels';
import { ringGuideElements } from '../graph/layout';
import { graphScale, viewportFor } from '../graph/scale';
import { applySelection } from '../graph/selection';
import { buildGraphStyle } from '../graph/style';
import { GRAPH_TOKENS } from '../graph/tokens';

/** キャンバスの大きさが変わってから描き直すまでの待ち（止まってから1回だけ描き直す。graph.md §5） */
const RESIZE_SETTLE_MS = 200;

// 選択はアプリが持つ（autounselectify）。ノードのドラッグはリングの位置の意味を崩すので禁止する（graph.md §2.3）
const CY_SETTINGS: CytoscapeOptions = {
  autounselectify: true,
  autoungrabify: true,
  boxSelectionEnabled: false,
  minZoom: 0.3,
  maxZoom: 3,
};

export type GraphCanvasControl = { resetView: () => void };

type Props = {
  /** 描く図。読み込み中・エラーの時は null（前の図を消す） */
  network: Network | null;
  selfId: string;
  selectedId: string | null;
  label: string;
  /** 人またはピアグループのノードを押した */
  onSelect: (kind: 'peer' | 'group', id: string, name: string) => void;
  /** 「全体を表示」の操作をツールバーから呼ぶための口 */
  controlRef: RefObject<GraphCanvasControl | null>;
};

export function GraphCanvas({ network, selfId, selectedId, label, onSelect, controlRef }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const cyRef = useRef<Core | null>(null);
  // Cytoscape.js のイベントから最新の値を読むため ref に写す（イベントを付け直さずに済ませる）
  const latest = useRef({ network, selfId, selectedId, onSelect });
  useEffect(() => {
    latest.current = { network, selfId, selectedId, onSelect };
  });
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
  }, [refreshLabels]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const cy = createCy({
      ...CY_SETTINGS,
      container,
      elements: [],
      // スタイルは縮尺によらないので、作る時に1回だけ渡す
      style: buildGraphStyle(GRAPH_TOKENS) as unknown as StylesheetJson,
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
          cy.resize();
          draw();
        }, RESIZE_SETTLE_MS);
      });
      observer.observe(container);
    }
    return () => {
      observer?.disconnect();
      clearTimeout(timer);
      controlRef.current = null;
      cy.destroy();
      cyRef.current = null;
    };
  }, [controlRef, draw, refreshLabels]);

  // 図が変わった時（初回・中心の切り替え・再読み込み）は作り直し、選択の枠も付け直す
  useEffect(() => {
    draw();
  }, [network, selfId, draw]);

  // 選択だけが変わった時は枠の付け外しだけ行う（拡大・移動の状態を保つ）
  useEffect(() => {
    const cy = cyRef.current;
    if (cy) applySelection(cy, selectedId);
  }, [selectedId]);

  return <div className="graph-canvas" role="img" aria-label={label} ref={containerRef} />;
}
