// Cytoscape.js の作成と破棄（graph.md §2.3）。入れ物ごとに1回だけ作り、network が変わっても作り直さない（要素だけ差し替える）。
// 押した点の知らせ、拡大の後の名前の当て直し（§13.2）、利用者が図を動かした印（§15.6）、キャンバスの大きさの変化の見張り（§15.3）、
// 「全体を表示」の口（controlRef）もここで付け外しする
import type { Core, CytoscapeOptions, StylesheetJson } from 'cytoscape';
import { type RefObject, useEffect } from 'react';
import { createCy } from '../../graph/createCy';
import { applyLabelScale } from '../../graph/labels';
import { type GraphScale, graphScale, sameScale, viewportFor } from '../../graph/scale';
import { buildGraphStyle } from '../../graph/style';
import { GRAPH_TOKENS } from '../../graph/tokens';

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

type Latest = {
  reducedMotion: boolean;
  onSelect: (kind: 'peer' | 'group', id: string, name: string) => void;
};

export type CyInstanceOptions = {
  containerRef: RefObject<HTMLDivElement | null>;
  cyRef: RefObject<Core | null>;
  latest: RefObject<Latest>;
  controlRef: RefObject<{ resetView: () => void } | null>;
  /** 今の図を作った時の縮尺（「全体を表示」で作り直すかを決める） */
  drawnScaleRef: RefObject<GraphScale | null>;
  /** 今の大きさで要素・スタイル・表示を作り直す */
  draw: () => void;
  /** キャンバスの大きさが変わった（止まってから 200ms 後） */
  resized: () => void;
  revealIfSheet: () => void;
  noteUserMoved: () => void;
  /** 壊す前の片付け（脈打ちの時計・覚えた値） */
  cleanup: () => void;
};

export function useCyInstance({
  containerRef,
  cyRef,
  latest,
  controlRef,
  drawnScaleRef,
  draw,
  resized,
  revealIfSheet,
  noteUserMoved,
  cleanup,
}: CyInstanceOptions): void {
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
    cy.on('dragpan pinchzoom scrollzoom', noteUserMoved);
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
        if (drawnScaleRef.current && !sameScale(drawnScaleRef.current, now)) {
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
      cleanup();
      controlRef.current = null;
      cy.destroy();
      cyRef.current = null;
    };
  }, [containerRef, cyRef, latest, controlRef, drawnScaleRef, draw, resized, revealIfSheet, noteUserMoved, cleanup]);
}
