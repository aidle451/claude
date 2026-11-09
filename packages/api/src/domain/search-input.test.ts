// 探す要求のクエリの検証（parseSearchQuery）の純関数のテスト。サブネットの部分（openapi の `GET /search` の subnet。ADR 0011）
// コードレビュー api C1 提案2: サブネットは正規化・前後の空白の除去をしない。長さは 1〜50 文字（コードポイントで数える）
import { describe, expect, it } from 'vitest';
import { AppError } from '../errors';
import { SEARCH_SUBNET_MAX, parseSearchQuery } from './search-input';

function expectInvalid(rawQuery: string): void {
  let caught: unknown;
  try {
    parseSearchQuery(rawQuery);
  } catch (error) {
    caught = error;
  }
  expect(caught, rawQuery).toBeInstanceOf(AppError);
  expect((caught as AppError).status).toBe(400);
  expect((caught as AppError).code).toBe('VALIDATION_ERROR');
}

const subnetOf = (rawQuery: string) => parseSearchQuery(rawQuery).subnet;
const EMOJI = '\u{1F600}';

describe('subnet の読み方（S2-1-07・S2-1-12）', () => {
  it('S2-1: 上限は 50 文字', () => {
    expect(SEARCH_SUBNET_MAX).toBe(50);
  });

  it('S2-1: 値をそのまま返す — 前後の空白を除かず、NFKC・小文字にそろえない', () => {
    expect(subnetOf('subnet=s1')).toBe('s1');
    expect(subnetOf('subnet=%20s1')).toBe(' s1');
    expect(subnetOf('subnet=s1%20')).toBe('s1 ');
    expect(subnetOf('subnet=+s1')).toBe(' s1');
    expect(subnetOf('subnet=S1')).toBe('S1');
    expect(subnetOf(`subnet=${encodeURIComponent('\uFF53\uFF11')}`)).toBe('\uFF53\uFF11');
    expect(subnetOf(`subnet=${encodeURIComponent('ｱｲﾃｨ')}`)).toBe('ｱｲﾃｨ');
    expect(subnetOf('')).toBeUndefined();
  });

  it('S2-1: ちょうど 50 文字は通り、51 文字は 400（コードポイントで数え、絵文字1個は1文字）', () => {
    expect(subnetOf(`subnet=${'s'.repeat(50)}`)).toBe('s'.repeat(50));
    expectInvalid(`subnet=${'s'.repeat(51)}`);
    expect(subnetOf(`subnet=${encodeURIComponent(EMOJI.repeat(50))}`)).toBe(EMOJI.repeat(50));
    expectInvalid(`subnet=${encodeURIComponent(EMOJI.repeat(51))}`);
    // 前後の空白も文字に数える（除かない）: 空白1つ＋49文字は通り、空白1つ＋50文字は 400
    expect(subnetOf(`subnet=%20${'s'.repeat(49)}`)).toBe(` ${'s'.repeat(49)}`);
    expectInvalid(`subnet=%20${'s'.repeat(50)}`);
  });

  it('S2-1: 1文字は通り、空文字は 400。空白だけ（除かないので1文字）は通る', () => {
    expect(subnetOf('subnet=s')).toBe('s');
    expectInvalid('subnet=');
    expect(subnetOf('subnet=%20')).toBe(' ');
  });
});
