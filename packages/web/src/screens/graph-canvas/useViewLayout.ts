// 図の表示（同心円・ネットワーク）ごとの位置の作りと切り替え（graph-style.md §18.1・§18.5・§18.7）。
// 図を作る時は選ばれている表示の要素を作り、切り替えは図を作り直さず、今ある点の位置・z・labelRoom と輪の目安だけを替える
// （脈打ち・選択・候補の印はそのまま）。同心円の値は、ネットワーク表示で作った図では同心円に切り替えた時に初めて作る（§18.5 の (b)）
import type { Network } from '@scb/shared';
import type { Core, ElementDefinition } from 'cytoscape';
import { type RefObject, useCallback, useRef } from 'react';
import { ringGuideElements } from '../../graph/layout';
import { type GraphScale, viewportFor } from '../../graph/scale';
import type { GraphView, NodeLayout } from '../../graph/view-layout';
import { drawnElements, networkLayoutOf } from './view-elements';

type Latest = { network: Network | null; selfId: string };

export type ViewLayout = {
  /** 図を作る時の要素（図が無ければ空）。作った時の表示を覚え、同心円の値の作り方を差し替える */
  elementsFor: (
    network: Network | null,
    selfId: string,
    scale: GraphScale,
    canvas: { width: number; height: number },
    view: GraphView,
  ) => ElementDefinition[];
  /** 図の表示を切り替える。今の表示と同じなら何もしない */
  switchView: (next: GraphView) => void;
  /** 部品を外す時の片付け */
  reset: () => void;
};

export function useViewLayout(
  cyRef: RefObject<Core | null>,
  containerRef: RefObject<HTMLDivElement | null>,
  latest: RefObject<Latest>,
  drawnScaleRef: RefObject<GraphScale | null>,
  relabel: () => void,
  revealIfSheet: () => void,
): ViewLayout {
  // 今の図の表示と、同心円の位置・z・labelRoom の作り方（図を作った時の縮尺の値。§18.1）
  const drawnView = useRef<GraphView>('concentric');
  const concentric = useRef<(() => ReadonlyMap<string, NodeLayout>) | null>(null);

  const elementsFor = useCallback<ViewLayout['elementsFor']>((network, selfId, scale, canvas, view) => {
    drawnView.current = view;
    concentric.current = null;
    if (!network) return [];
    const drawn = drawnElements(network, selfId, scale, canvas, view);
    concentric.current = drawn.concentric;
    return drawn.elements;
  }, []);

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
      const scale = drawnScaleRef.current;
      const { network: net, selfId: self } = latest.current;
      // 図が無い間（読み込み中・エラー）は何もしない。届いた時に図を作る側が選ばれている表示で描く（S2-3-28）
      if (!cy || !container || !scale || !net) return;
      const layout = next === 'network' ? networkLayoutOf(net, self, scale) : (concentric.current?.() ?? null);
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
    [cyRef, containerRef, latest, drawnScaleRef, relabel, revealIfSheet],
  );

  const reset = useCallback(() => {
    concentric.current = null;
  }, []);

  return { elementsFor, switchView, reset };
}
