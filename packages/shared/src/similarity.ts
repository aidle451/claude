// 似ている度（強さ）＝ 2つのインターフェース集合の Jaccard 係数（docs/design/network.md §1・§10・§13.2）。
// api（応答の strength・similarity）と web（ネットワーク表示の配置。ADR 0013 の決定 1）が同じ関数を使うため、ここに置く
import type { Interface } from './index';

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

/**
 * インターフェースの一覧を「種別と名前の組」の集合にする（network.md §13.2）。
 * 組は1つのインターフェースに1つだけ（DB の一意の制約）なので、id の集合で比べた値（API の strength）と同じになる。
 * 名前だけで比べると、種別の違う同じ名前を同じとみなしてしまう
 */
export function interfaceKeys(list: readonly Interface[]): Set<string> {
  // 種別は英小文字の決まった値で「:」を含まないので、最初の「:」で区切れば名前に「:」があっても組が1つに決まる
  return new Set(list.map((item) => `${item.category}:${item.name}`));
}

/** インターフェースの一覧どうしの似ている度（並び・重複に頼らず集合として比べる） */
export function interfaceSimilarity(a: readonly Interface[], b: readonly Interface[]): number {
  return similarity(interfaceKeys(a), interfaceKeys(b));
}
