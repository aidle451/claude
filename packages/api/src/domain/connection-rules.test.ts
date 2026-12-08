// グループの接続の申請の賛否の判定（純関数）のテスト。受入条件 T7-9-01（Sprint 3 総合レビュー B5。ADR 0009・0010 の過半数）。
// 関数の形（このテストで決めた。名前と置き場所は T7-9-01 の「DB を使わない純関数」に合わせた）:
//   judgeVotes({ side, approvals, rejections, size }) → 'forward' | 'accepted' | 'declined' | 'undecided'
//     side: 'from'（申請する側のグループのメンバーの賛否）| 'to'（相手側の賛否）
//     'forward' = 相手へ届ける（from の賛成の過半数）、'accepted' = 成立、'declined' = 不成立、'undecided' = まだ
//   入力の前提: 賛成 ≧ 0、反対 ≧ 0、人数 ≧ 1、賛成 + 反対 ≦ 人数（前提の注釈は関数に書く。T7-9-01）
// 過半数は「人数 × 2 > メンバーの人数」（ちょうど半数は不成立）
import { describe, expect, it } from 'vitest';
import * as rules from './connection-rules';

type Side = 'from' | 'to';
type Outcome = 'forward' | 'accepted' | 'declined' | 'undecided';
type JudgeVotes = (input: { side: Side; approvals: number; rejections: number; size: number }) => Outcome;

function judgeVotes(): JudgeVotes {
  const fn = (rules as unknown as { judgeVotes?: JudgeVotes }).judgeVotes;
  if (typeof fn !== 'function')
    throw new Error('domain/connection-rules.ts が judgeVotes を書き出していません（T7-9-01）');
  return fn;
}

describe('judgeVotes の表（T7-9-01）', () => {
  const TABLE: [string, Side, number, number, number, Outcome][] = [
    ['from で賛成が過半数 → 相手へ届ける', 'from', 2, 0, 3, 'forward'],
    ['from で反対が過半数 → 不成立', 'from', 0, 2, 3, 'declined'],
    ['to で賛成が過半数 → 成立', 'to', 2, 1, 3, 'accepted'],
    ['to で反対が過半数 → 不成立', 'to', 1, 2, 3, 'declined'],
    ['from でどちらも過半数でない → まだ', 'from', 1, 1, 3, 'undecided'],
    ['to でどちらも過半数でない → まだ', 'to', 1, 0, 3, 'undecided'],
    ['from で賛成がちょうど半数 → まだ', 'from', 2, 0, 4, 'undecided'],
    ['to で賛成がちょうど半数 → まだ', 'to', 2, 2, 4, 'undecided'],
    ['from で反対がちょうど半数 → まだ', 'from', 1, 2, 4, 'undecided'],
    ['to で反対がちょうど半数 → まだ', 'to', 0, 2, 4, 'undecided'],
    ['1人のグループの from で賛成1 → 相手へ届ける', 'from', 1, 0, 1, 'forward'],
    ['相手がピア（to・人数1）で承認 → 成立', 'to', 1, 0, 1, 'accepted'],
    ['相手がピア（to・人数1）で辞退 → 不成立', 'to', 0, 1, 1, 'declined'],
  ];
  for (const [title, side, approvals, rejections, size, want] of TABLE) {
    it(`T7-9: ${title}（側 ${side}・賛成 ${approvals}・反対 ${rejections}・人数 ${size}）（T7-9-01）`, () => {
      expect(judgeVotes()({ side, approvals, rejections, size })).toBe(want);
    });
  }
});

describe('前提の内のすべての入力で、決まりどおり（判定の順に頼らない。T7-9-01）', () => {
  /** 受入条件の決まりをそのまま書いたもの（過半数は 人数 × 2 > メンバーの人数） */
  function expected(side: Side, approvals: number, rejections: number, size: number): Outcome {
    const yes = approvals * 2 > size;
    const no = rejections * 2 > size;
    if (yes && no) throw new Error('前提の内では両方が過半数にならない');
    if (yes) return side === 'from' ? 'forward' : 'accepted';
    if (no) return 'declined';
    return 'undecided';
  }

  it('T7-9: 人数 1〜9、賛成 + 反対 ≦ 人数 のすべての組と両方の側で、結果が決まりと一致する（T7-9-01）', () => {
    const fn = judgeVotes();
    const wrong: string[] = [];
    let count = 0;
    for (const side of ['from', 'to'] as const)
      for (let size = 1; size <= 9; size += 1)
        for (let approvals = 0; approvals <= size; approvals += 1)
          for (let rejections = 0; approvals + rejections <= size; rejections += 1) {
            count += 1;
            const got = fn({ side, approvals, rejections, size });
            const want = expected(side, approvals, rejections, size);
            if (got !== want) wrong.push(`${side} 賛成${approvals} 反対${rejections} 人数${size}: ${got} ≠ ${want}`);
          }
    expect(count).toBeGreaterThan(300);
    expect(wrong).toEqual([]);
  });

  it('T7-9: 申請の時の判定（代表の賛成1人・反対0）は「相手へ届ける」か「まだ」だけで、人数 1 の時だけ届ける（T7-9-01。今の isMajority(1, size) と同じ）', () => {
    const fn = judgeVotes();
    for (let size = 1; size <= 9; size += 1) {
      expect(fn({ side: 'from', approvals: 1, rejections: 0, size }), `人数 ${size}`).toBe(
        size === 1 ? 'forward' : 'undecided',
      );
    }
  });
});
