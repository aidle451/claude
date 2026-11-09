// 探すキーワードの比べ方と並べ方の純関数のテスト（docs/design/network.md §12.2・§12.3。ADR 0011）
// コードレビュー api C1 提案3: compareCodePoints が「UTF-16 の < と並びが違う」所でコードポイント順になることを確かめる
// （DB の COLLATE "C" とそろえるため。< に戻されると、ここが失敗する）
import { describe, expect, it } from 'vitest';
import { compareCodePoints, matchesAllWords, normalizeForSearch, searchWords } from './search-text';

// U+FF61（半角の句点。BMP の中で U+D800 より後）と U+2000B（サロゲートの対で書く文字）
const HALF_STOP = '\uFF61';
const SURROGATE_CHAR = String.fromCodePoint(0x2000b);

describe('compareCodePoints（S2-1-02・S2-1-09 の name・id の並び）', () => {
  it('S2-1: U+FF61 と U+2000B はコードポイント順で U+FF61 が先。UTF-16 の < では逆になる組で確かめる', () => {
    // 前提: この組は UTF-16 の単位で比べると並びが逆になる（< に戻すと下の期待が外れる）
    expect(SURROGATE_CHAR < HALF_STOP).toBe(true);
    expect(compareCodePoints(HALF_STOP, SURROGATE_CHAR)).toBeLessThan(0);
    expect(compareCodePoints(SURROGATE_CHAR, HALF_STOP)).toBeGreaterThan(0);
  });

  it('S2-1: 並べ替えに使うと、サロゲートの名前は BMP の後ろの文字より後に来る', () => {
    const names = [`a${SURROGATE_CHAR}`, `a${HALF_STOP}`, 'ab', 'a'];
    expect([...names].sort(compareCodePoints)).toEqual(['a', 'ab', `a${HALF_STOP}`, `a${SURROGATE_CHAR}`]);
  });

  it('S2-1: 同じ文字列は 0、先頭が同じなら短い方が先、ASCII は文字コード順', () => {
    expect(compareCodePoints('', '')).toBe(0);
    expect(compareCodePoints(SURROGATE_CHAR, SURROGATE_CHAR)).toBe(0);
    expect(compareCodePoints('ピアZ', 'ピアZ')).toBe(0);
    expect(compareCodePoints('ab', 'abc')).toBeLessThan(0);
    expect(compareCodePoints('abc', 'ab')).toBeGreaterThan(0);
    expect(compareCodePoints('B', 'a')).toBeLessThan(0);
    expect(compareCodePoints('0e', 'fe')).toBeLessThan(0);
  });

  it('S2-1: サロゲートの文字は1文字として比べる（UTF-16 の単位で比べると逆になる組を含む）', () => {
    // 1つ目: 先頭が同じなら短い方が先。2つ目: どちらも UTF-16 では2単位だが、先頭のコードポイント U+FF61 < U+2000B で決まる（< では逆）
    expect(compareCodePoints(SURROGATE_CHAR, `${SURROGATE_CHAR}a`)).toBeLessThan(0);
    expect(compareCodePoints(`${HALF_STOP}${HALF_STOP}`, SURROGATE_CHAR)).toBeLessThan(0);
  });
});

describe('normalizeForSearch・searchWords・matchesAllWords（S2-1-03〜S2-1-05）', () => {
  it('S2-1: NFKC と英字の小文字にそろえる（全角英数・半角カナ）', () => {
    expect(normalizeForSearch('ＡＢＣ１２３')).toBe('abc123');
    expect(normalizeForSearch('ﾎﾞｳｻｲ')).toBe('ボウサイ');
    expect(normalizeForSearch('Bosai')).toBe('bosai');
  });

  it('S2-1: 半角空白の続き・全角空白で区切り、空の語は捨てる', () => {
    expect(searchWords('防災  訓練')).toEqual(['防災', '訓練']);
    expect(searchWords(`防災${String.fromCodePoint(0x3000)}訓練`)).toEqual(['防災', '訓練']);
    expect(searchWords('ＩＴ')).toEqual(['it']);
    expect(searchWords('')).toEqual([]);
  });

  it('S2-1: 語ごとに1つの項目に当てる。項目の境目をまたいだ語は当たらない。語が無ければ true', () => {
    expect(matchesAllWords(['防災', '熊本'], ['防災訓練', '熊本市'])).toBe(true);
    expect(matchesAllWords(['防災', '福岡'], ['防災訓練', '熊本市'])).toBe(false);
    expect(matchesAllWords(['練熊'], ['防災訓練', '熊本市'])).toBe(false);
    expect(matchesAllWords([], [])).toBe(true);
  });
});
