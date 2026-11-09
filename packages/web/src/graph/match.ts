// 探した候補の印（docs/design/ui/graph-style.md §12.2）。
// 図は作り直さず、クラスの付け外しだけで印を替える（拡大・位置・脈打ちを保つ。§12.3）
import type { Core } from 'cytoscape';

/** 候補の印のクラス（スタイルの 7b・7c） */
export const MATCH_CLASS = 'match';

/**
 * すべての点から印を外し、人の点（hop を持ち isGroup を持たない）で peerIds にあり自分でないものと、
 * グループの点（isGroup）で groupIds にあるものにだけ付ける。輪の目安・線には付けない。data は変えない
 */
export function applyMatch(
  cy: Core,
  peerIds: ReadonlySet<string>,
  groupIds: ReadonlySet<string>,
  selfId: string,
): void {
  cy.batch(() => {
    cy.nodes().forEach((node) => {
      const id = node.id();
      const isGroup = node.data('isGroup') === true;
      const isPerson = !isGroup && node.data('hop') !== undefined;
      const on = (isPerson && id !== selfId && peerIds.has(id)) || (isGroup && groupIds.has(id));
      node.toggleClass(MATCH_CLASS, on);
    });
  });
}

/** 印を付けた人の数とグループの数（凡例の「図に 3人・1個」。graph-style.md §12.4） */
export function matchCounts(cy: Core): { peers: number; groups: number } {
  const nodes = cy.nodes(`.${MATCH_CLASS}`);
  const groups = nodes.filter((n) => n.data('isGroup') === true).length;
  return { peers: nodes.length - groups, groups };
}
