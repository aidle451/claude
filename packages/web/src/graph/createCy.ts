// Cytoscape.js を作る唯一の入口（docs/design/ui/graph-style.md §9 (b)）。
// 画面のテストではこのモジュールを差し替え、描画なしの Cytoscape.js を返して設定やクラスを確かめる
import cytoscape, { type Core, type CytoscapeOptions } from 'cytoscape';

export function createCy(options: CytoscapeOptions): Core {
  return cytoscape(options);
}
