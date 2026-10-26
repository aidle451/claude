// ログイン画面の絞り込みの純関数のテスト。受入条件 S1-1-29（login.md §2.3。サイクル2で新設）
// 比べる時は (1) 全角と半角の英数字・全角と半角のカナ（NFKC）、(2) 半角・全角の空白の有無、(3) 英字の大文字・小文字 の違いを無視する
import { describe, expect, it } from 'vitest';
import { groupBySubnet, matchesPeerFilter, normalizeForFilter } from './filter';

describe('normalizeForFilter（S1-1-29）', () => {
  const cases: [string, string, string][] = [
    ['全角英字を半角に、大文字を小文字に', 'ＩＴ', 'it'],
    ['全角の小文字の英字', 'ｉｔ', 'it'],
    ['全角数字を半角に', '１２３', '123'],
    ['半角カナ（濁点・長音を含む）を全角に', 'ﾃﾞｰﾀ', 'データ'],
    ['半角の空白を取り除く', '山田 太郎', '山田太郎'],
    ['全角の空白を取り除く', '山田　太郎', '山田太郎'],
    ['前後と連続する空白も取り除く', ' 　山田  太郎　 ', '山田太郎'],
    ['英字の大文字を小文字に', 'NPO', 'npo'],
    ['空白だけは空になる', ' 　 　', ''],
    ['空はそのまま空', '', ''],
  ];
  for (const [label, input, expected] of cases) {
    it(`S1-1: ${label}（「${input}」→「${expected}」）（S1-1-29）`, () => {
      expect(normalizeForFilter(input)).toBe(expected);
    });
  }
});

describe('matchesPeerFilter（S1-1-29）', () => {
  const yamada = { name: '山田 太郎', affiliation: 'まちづくり NPO' };
  const suzuki = { name: '鈴木 一郎', affiliation: '地域の IT 企業' };
  const tanaka = { name: '田中 三郎', affiliation: 'データ分析ラボ' };
  const takahashi = { name: '高橋 四郎', affiliation: 'ｶﾌｪ経営' };
  const noAffiliation = { name: '木村 五郎', affiliation: '' };

  const hits: [string, { name: string; affiliation: string }, string][] = [
    ['空白なしの「山田太郎」で「山田 太郎」に当たる', yamada, '山田太郎'],
    ['全角の空白入りの「山田　太郎」でも当たる', yamada, '山田　太郎'],
    ['名前の一部（姓だけ）で当たる', yamada, '山田'],
    ['全角の「ｉｔ」で所属に「IT」を含む人に当たる', suzuki, 'ｉｔ'],
    ['全角の大文字「ＩＴ」でも当たる', suzuki, 'ＩＴ'],
    ['半角の「ﾃﾞｰﾀ」で所属に「データ」を含む人に当たる', tanaka, 'ﾃﾞｰﾀ'],
    ['全角の「カフェ」で所属に半角の「ｶﾌｪ」を含む人に当たる', takahashi, 'カフェ'],
    ['小文字の「npo」で所属の「NPO」に当たる', yamada, 'npo'],
    ['所属の途中の文字で当たる（部分一致）', tanaka, '分析'],
    ['空の入力は誰にでも当たる', noAffiliation, ''],
    ['空白だけの入力は空と同じく誰にでも当たる', noAffiliation, ' 　'],
  ];
  for (const [label, peer, query] of hits) {
    it(`S1-1: ${label}（S1-1-29）`, () => {
      expect(matchesPeerFilter(peer, query)).toBe(true);
    });
  }

  const misses: [string, { name: string; affiliation: string }, string][] = [
    ['名前にも所属にも無い文字は当たらない', yamada, '佐藤'],
    ['所属が空の人は所属の文字では当たらない', noAffiliation, 'ラボ'],
    ['「ｉｔ」は所属に IT を含まない人には当たらない', tanaka, 'ｉｔ'],
    ['名前と所属をまたいだ文字は当たらない（別々に比べる）', yamada, '太郎まちづくり'],
  ];
  for (const [label, peer, query] of misses) {
    it(`S1-1: ${label}（S1-1-29）`, () => {
      expect(matchesPeerFilter(peer, query)).toBe(false);
    });
  }
});

describe('groupBySubnet（S1-1-29 の見出しの前提・login.md §2.2）', () => {
  it('S1-1: 応答の順を保ったままサブネットごとにまとめ、人のいないサブネットは作らない（S1-1-29）', () => {
    const peers = [
      { id: '1', subnet: 'IT' },
      { id: '2', subnet: 'IT' },
      { id: '3', subnet: 'パブリック' },
      { id: '4', subnet: '大学' },
    ];
    expect(groupBySubnet(peers)).toEqual([
      { subnet: 'IT', peers: [peers[0], peers[1]] },
      { subnet: 'パブリック', peers: [peers[2]] },
      { subnet: '大学', peers: [peers[3]] },
    ]);
    expect(groupBySubnet(peers.filter((p) => p.subnet !== 'パブリック')).map((g) => g.subnet)).toEqual(['IT', '大学']);
    expect(groupBySubnet([])).toEqual([]);
  });
});
