// つながり・接続のドメインの小さな決まり（data-model §2.5・§2.13・§2.15、ADR 0009 の過半数）

/**
 * 無向の組を (小さい方, 大きい方) に並べ替える。connections の peer_a < peer_b、group_group_connections の group_a < group_b に使う。
 * id は小文字・ハイフン付きの正規形で、その文字列順は PostgreSQL の uuid の比較順と一致する（data-model §2.5）
 */
export function orderedPair(x: string, y: string): [string, string] {
  return x < y ? [x, y] : [y, x];
}

/** 過半数: 人数 × 2 > その側の人数（ちょうど半数は不成立。ADR 0009） */
export function isMajority(count: number, memberCount: number): boolean {
  return count * 2 > memberCount;
}
