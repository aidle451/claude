// 選択中の枠の付け外し（docs/design/ui/graph-style.md §5）。
// Cytoscape.js の選択の仕組みは使わず（autounselectify）、選択はアプリの状態で持ってクラスで描く
import type { Core } from 'cytoscape';

export const SELECTED_CLASS = 'is-selected';

export function applySelection(cy: Core, selectedId: string | null): void {
  cy.batch(() => {
    cy.nodes().removeClass(SELECTED_CLASS);
    if (selectedId === null) return;
    // 輪の目安は人ではないので選ばない（図に無い id ならどのノードにも付けない）
    cy.getElementById(selectedId)
      .filter((n) => n.isNode() && !n.hasClass('ring-guide'))
      .addClass(SELECTED_CLASS);
  });
}
