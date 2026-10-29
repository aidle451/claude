// ピアグループの置き場所の計算の重さを確かめる入力（コードレビュー C1 要修正1）。
// group-layout.test.ts（時間・結果）と group-layout-cost.test.ts（調べる量）で共通に使う
import { toGraphElements } from '../graph/elements';
import type { GraphScale } from '../graph/scale';

export type LayoutInputPerson = { id: string; hop: number; x: number; y: number; size: number; label: string };

/** 人 60人（中心 1・1次 10・2次 25・3次 24） */
export const LARGE_COUNTS = [1, 10, 25, 24] as const;

const CENTER = 'p0-00';

/** ホップごとの人数の図（id は p<ホップ>-<2桁>。名前はシードと同じ長さ。degree 4）を描いた時の人の位置 */
export function personsByCounts(scale: GraphScale, counts: readonly number[]): LayoutInputPerson[] {
  const nodes = counts.flatMap((n, hop) =>
    Array.from({ length: n }, (_, i) => ({
      id: `p${hop}-${String(i).padStart(2, '0')}`,
      name: hop === 0 ? '山田 太郎' : `人物${hop}-${String(i).padStart(2, '0')}`,
      hop,
      degree: 4,
    })),
  );
  const network = { center: CENTER, nodes, edges: [] } as unknown as Parameters<typeof toGraphElements>[0];
  return toGraphElements(network, CENTER, scale).nodes.map((n) => ({
    id: n.data.id,
    hop: n.data.hop,
    x: n.position.x,
    y: n.position.y,
    size: n.data.size,
    label: n.data.label,
  }));
}

/**
 * グループ n 個（メンバー 3人ずつ。1次・2次・3次から1人ずつ、決まった選び方）。名前の長さはまちまち。
 * Sprint 3 で四角の大きさが多さ（degree）になったので、groups の項目を { id, name, degree }（どれも 0）に読み替えた
 */
export function largeGroups(n: number): {
  groups: { id: string; name: string; degree: number }[];
  lines: { group: string; peer: string }[];
} {
  const groups: { id: string; name: string; degree: number }[] = [];
  const lines: { group: string; peer: string }[] = [];
  for (let k = 0; k < n; k += 1) {
    const id = `g-${String(k).padStart(2, '0')}`;
    groups.push({ id, name: `${'まちの会'.repeat(1 + (k % 3))}${k}`, degree: 0 });
    for (const peer of [
      `p1-${String(k % 10).padStart(2, '0')}`,
      `p2-${String((k * 3) % 25).padStart(2, '0')}`,
      `p3-${String((k * 7) % 24).padStart(2, '0')}`,
    ]) {
      lines.push({ group: id, peer });
    }
  }
  return { groups, lines };
}
