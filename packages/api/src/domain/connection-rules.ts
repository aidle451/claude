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

/** 賛否を集めている側。from = 申請する側のグループのメンバー、to = 相手側（グループのメンバーか、相手のピア本人） */
export type VoteSide = 'from' | 'to';

/** 賛否の判定の結果。forward = 相手へ届ける、accepted = 成立、declined = 不成立、undecided = まだ */
export type VoteOutcome = 'forward' | 'accepted' | 'declined' | 'undecided';

/**
 * ある側の賛否の数から、申請をどうするかを決める（DB を使わない。Sprint 3 総合レビュー B5・T7-9-01）。
 * 側で先に分け、条件を並べる順に結果が頼らないようにする（from の賛成の過半数は「成立」でなく「相手へ届ける」。
 * 以前は「賛成の過半数かつ from」を先に確かめる並びの順で区別していた）。
 * 入力の前提: 賛成 ≧ 0、反対 ≧ 0、人数 ≧ 1、賛成 + 反対 ≦ 人数（賛否は1人1回・変えられないため）。
 * この前提の内では賛成と反対が同時に過半数にならない
 */
export function judgeVotes(input: {
  side: VoteSide;
  approvals: number;
  rejections: number;
  size: number;
}): VoteOutcome {
  const { side, approvals, rejections, size } = input;
  // 前提の内では賛成と反対の過半数は同時に成り立たないので、次の2つを確かめる順は結果に関わらない
  const approved = isMajority(approvals, size);
  const rejected = isMajority(rejections, size);
  if (side === 'from') {
    return approved ? 'forward' : rejected ? 'declined' : 'undecided';
  }
  return approved ? 'accepted' : rejected ? 'declined' : 'undecided';
}
