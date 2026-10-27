// 名前の出し分け（docs/design/ui/graph-style.md §6.1）。
// Cytoscape.js の min-zoomed-font-size は境目を画素比で 2 のべき乗に丸めるため、画素比 2 以上の端末で
// 最初から2次・3次の名前が出てしまった（サイクル1 不具合1）。そこでアプリが cy.zoom()（CSS の px 基準で
// 画素比を含まない）と縦の縮尺だけから判定し、隠す人にクラスを付ける
import type { Core } from 'cytoscape';
import type { Hop } from './layout';
import type { GraphScale } from './scale';
import { LABEL_HIDDEN_CLASS } from './style';
import { GRAPH_TOKENS } from './tokens';

/** main = 中心・1次の名前、sub = 2次・3次の名前を出すか */
export type LabelVisibility = { main: boolean; sub: boolean };

/**
 * ringScale には縦の縮尺 scale.ringY を渡す。横の縮尺は PC でたいてい 1 なので、横で判定すると
 * 小さく縮めても2次・3次が出て読めない大きさになるため。境目ちょうどは「出す」
 */
export function labelVisibility(ringScale: number, zoom: number): LabelVisibility {
  const t = GRAPH_TOKENS;
  return { main: zoom >= t.labelMainMinZoom, sub: ringScale * zoom >= t.labelSubScale };
}

/** 2次・3次の名前が出る最小の拡大率 */
export function subLabelMinZoom(scale: GraphScale): number {
  return GRAPH_TOKENS.labelSubScale / scale.ringY;
}

/** 選択中かどうかは見ない（選択中の名前はスタイルの並びで戻す。§7 の 11） */
export function isLabelHidden(hop: Hop, vis: LabelVisibility): boolean {
  return hop >= 2 ? !vis.sub : !vis.main;
}

/**
 * 人のノード（data の hop を持つもの。輪の目安は除く）とピアグループのノードに、今の拡大率で隠すクラスを付け外しする。
 * グループの名前は長いものが多く人の名前とぶつかりやすいので、2次・3次と同じ扱いにする（graph-style.md §6.2）。
 * isLabelHidden には例外を足さない（hop を持たないものを hop 0 と取り違えないため）
 */
export function applyLabelVisibility(cy: Core, ringScale: number): LabelVisibility {
  const vis = labelVisibility(ringScale, cy.zoom());
  cy.batch(() => {
    cy.nodes('[hop]').forEach((node) => {
      node.toggleClass(LABEL_HIDDEN_CLASS, isLabelHidden(node.data('hop') as Hop, vis));
    });
    cy.nodes('[?isGroup]').forEach((node) => {
      // 名前の場所を取れなかったグループ（labelRoom が false）は、拡大しても選ぶまで出さない（§6.2。サイクル2）
      node.toggleClass(LABEL_HIDDEN_CLASS, !vis.sub || node.data('labelRoom') !== true);
    });
  });
  return vis;
}
