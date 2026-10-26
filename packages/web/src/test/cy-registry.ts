// Cytoscape.js を作る関数（graph/createCy.ts の createCy）の差し替え（docs/design/ui/graph-style.md §9 (b)）
// 画面のテストでは vi.mock の中で loadFakeCreateCy() を呼び、描画なしの Cytoscape.js を返す createCy に差し替える。
// 渡された設定と作った Cytoscape.js を created に記録し、テストから設定・ノードのクラス・tap を確かめる
import type cytoscape from 'cytoscape';

export type CreatedCy = { options: Record<string, unknown>; cy: cytoscape.Core };

export const created: CreatedCy[] = [];

/**
 * 差し替え用の createCy を作る。cytoscape は差し替えが使われる時に初めて読み込む
 * （グラフを描かないテストや、実装前で cytoscape が未導入の時に、ファイル全体の読み込みで失敗させないため）
 */
export async function loadFakeCreateCy(): Promise<(options: Record<string, unknown>) => cytoscape.Core> {
  const name = 'cytoscape';
  const mod = (await import(/* @vite-ignore */ name)) as { default: typeof cytoscape };
  return (options) => {
    const cy = mod.default({ ...(options as cytoscape.CytoscapeOptions), container: undefined, headless: true });
    created.push({ options, cy });
    return cy;
  };
}

/** 最後に作った Cytoscape.js */
export function latestCy(): cytoscape.Core {
  const last = created.at(-1);
  if (!last) throw new Error('Cytoscape.js がまだ作られていません（createCy が呼ばれていない）');
  return last.cy;
}

/** 輪の目安（ring-guide）を除いた人のノード */
export function personNodes(cy: cytoscape.Core): cytoscape.NodeCollection {
  return cy.nodes().filter((n) => !n.hasClass('ring-guide'));
}

/** クラス is-selected を持つノードの id の一覧 */
export function selectedIds(cy: cytoscape.Core): string[] {
  return cy
    .nodes()
    .filter((n) => n.hasClass('is-selected'))
    .map((n) => n.id());
}

export function resetCreated() {
  created.length = 0;
}
