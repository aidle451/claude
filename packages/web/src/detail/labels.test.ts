// 詳細ペインの文言の純関数のテスト（detail-pane.md §3・§4・§8）。受入条件 S1-3-21・S1-3-22・S1-4-14
// 画面のテスト（App.detail.test.tsx）では一部の経路しか通らないため、関数ごとに直接確かめる（総合レビュー C1 の提案）
import { describe, expect, it } from 'vitest';
import { INTERFACE_CATEGORIES, hopLabel, isUnset, networkButtonLabel, similarityPercent } from './labels';

describe('hopLabel（S1-3-21）', () => {
  const cases: [number | null, string, string][] = [
    [1, 'あなたから1次', '直接のつながりです'],
    [2, 'あなたから2次', '知り合いの知り合いです'],
    [3, 'あなたから3次', '知り合いの知り合いの、その先の人です'],
    [null, 'あなたから3次より遠い', '3次までのつながりでは届かない人です'],
  ];
  for (const [hop, main, sub] of cases) {
    it(`S1-3: hop が ${String(hop)} なら「${main}」（自分が基準と分かる表記）（S1-3-21）`, () => {
      expect(hopLabel(hop)).toEqual({ main, sub });
    });
  }
});

describe('similarityPercent（S1-3-20・detail-pane.md §3.1）', () => {
  const cases: [number, string][] = [
    [0, '0%'],
    [1, '100%'],
    [2 / 3, '67%'],
    [1 / 3, '33%'],
    [0.4, '40%'],
    [0.665, '67%'],
    [0.004, '0%'],
    [0.005, '1%'],
    [0.994, '99%'],
    [0.995, '100%'],
  ];
  for (const [value, expected] of cases) {
    it(`S1-3: 似ている度 ${value} は「${expected}」（整数に四捨五入、% は半角）（S1-3-20）`, () => {
      expect(similarityPercent(value)).toBe(expected);
    });
  }

  it('S1-3: 0〜1 の外の値は 0%・100% に収める（S1-3-20）', () => {
    expect(similarityPercent(-0.2)).toBe('0%');
    expect(similarityPercent(1.5)).toBe('100%');
  });
});

describe('isUnset（S1-3-22）', () => {
  const cases: [string, boolean][] = [
    ['', true],
    [' ', true],
    ['　', true],
    [' \n\t　', true],
    ['熊本市', false],
    [' 熊本市 ', false],
  ];
  for (const [value, expected] of cases) {
    it(`S1-3: ${JSON.stringify(value)} は未登録${expected ? 'とみなす' : 'ではない'}（S1-3-22）`, () => {
      expect(isUnset(value)).toBe(expected);
    });
  }
});

describe('INTERFACE_CATEGORIES（S1-3-20。Sprint 2 で改名。detail-pane.md §8）', () => {
  it('S1-3: インターフェースの種別は 思い・技術・活動 の順で、thought・skill・activity に対応する（S1-3-20・PG-1-07）', () => {
    expect(INTERFACE_CATEGORIES).toEqual([
      { category: 'thought', label: '思い' },
      { category: 'skill', label: '技術' },
      { category: 'activity', label: '活動' },
    ]);
  });
});

describe('networkButtonLabel（S1-4-14・detail-pane.md §4）', () => {
  const SELF = 'self-id';
  const SATO = 'sato-id';
  const KIMURA = 'kimura-id';
  const cases: [string, string, string, string | null][] = [
    ['自分以外の詳細・中心はその人でない', SATO, SELF, 'この人のつながりを見る'],
    ['自分以外の詳細・中心が別の人', SATO, KIMURA, 'この人のつながりを見る'],
    ['自分以外の詳細・中心がその人', SATO, SATO, null],
    ['自分の詳細・中心が自分以外', SELF, SATO, '自分のつながりを見る'],
    ['自分の詳細・中心が自分', SELF, SELF, null],
  ];
  for (const [label, detailId, centerId, expected] of cases) {
    it(`S1-4: ${label} → ${expected === null ? '出さない' : `「${expected}」`}（S1-4-14）`, () => {
      expect(networkButtonLabel(detailId, centerId, SELF)).toBe(expected);
    });
  }
});
