// シードの 山田 太郎 中心と同じ人数（中心1人・1次7人・2次21人・3次19人）の network を作るテストの補助。
// 名前・つながりは仮のもの（線は無い）。位置・大きさ・重なり順の計算だけを確かめるテストで使う。
// 使う所: graph/label-overlap.test.ts（多さを全員そろえる）、graph/style.test.ts（多さを 1〜10 でばらす）
// Sprint 3 サイクル2 で、2つのファイルに引数の違う同じ名前の関数があったのをここにまとめた（T3-2-02。総合レビュー C1 要修正5）
import type { toGraphElements } from '../graph/elements';

/** ホップごとの人数（シードの 山田 太郎 中心と同じ） */
export const SEED_LIKE_COUNTS = [1, 7, 21, 19] as const;

/** 中心の id */
export const SEED_LIKE_CENTER = 'p0-00';

/**
 * ホップごとに SEED_LIKE_COUNTS の人数の network。id は `p<ホップ>-<ホップの中の番号2桁>`、中心は `p0-00`。
 * 多さ（degree）は degreeOf(ホップ, ホップの中の番号) で決める（全員同じにする時は `() => n`）
 */
export function seedLikeNetwork(degreeOf: (hop: number, index: number) => number) {
  const nodes = SEED_LIKE_COUNTS.flatMap((n, hop) =>
    Array.from({ length: n }, (_, i) => ({
      id: `p${hop}-${String(i).padStart(2, '0')}`,
      name: `人${hop}-${i}`,
      hop,
      degree: degreeOf(hop, i),
    })),
  );
  return { center: SEED_LIKE_CENTER, nodes, edges: [] } as unknown as Parameters<typeof toGraphElements>[0];
}
