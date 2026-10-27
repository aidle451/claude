// 似ている度（強さ）＝ 2つのインターフェース集合の Jaccard 係数（ピアどうし・ピアとピアグループで共通。docs/design/network.md §1・§10）
// 保存せず要求のたびに計算するため、DB を使わない純関数にする

/** |A ∩ B| / |A ∪ B|。両方とも空なら 0。丸めずに返す（表示の丸めは画面が行う） */
export function similarity(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  // 小さい方の集合で回して共通部分を数える（引数の順に依らず同じ値になる）
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  let shared = 0;
  for (const item of small) {
    if (large.has(item)) {
      shared += 1;
    }
  }
  const union = a.size + b.size - shared;
  return union === 0 ? 0 : shared / union;
}
