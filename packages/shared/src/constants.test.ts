// エラーコードとベースパスの共通化のテスト。受入条件 T1-2-01・T1-2-02
//
// 公開する定数の名前は仕様に無いため、仮に ERROR_CODES（全コードの配列）と API_BASE_PATH とする（報告に記載）。
// 型 ErrorCode は T1-2-01 で名前が決まっている
import { readFileSync } from 'node:fs';
import { describe, expect, expectTypeOf, it } from 'vitest';
import { API_BASE_PATH, ERROR_CODES, ERROR_MESSAGES, type ErrorCode } from './index';

const SPEC = readFileSync(new URL('../../../spec/openapi.yaml', import.meta.url), 'utf8').replace(/\r\n?/g, '\n');

/**
 * openapi.yaml の components.schemas.ErrorCode の enum を取り出す。
 * YAML の解析器を足さずに読むため、「    ErrorCode:」の節の「      enum:」の下の「        - 値」を集める
 */
function errorCodeEnum(): string[] {
  const start = SPEC.indexOf('\n    ErrorCode:\n');
  expect(start, 'openapi.yaml に ErrorCode がありません').toBeGreaterThan(0);
  const rest = SPEC.slice(start + 1)
    .split('\n')
    .slice(1);
  const section: string[] = [];
  for (const line of rest) {
    // 同じ深さ（4つの空白）の次のスキーマで終わり
    if (/^ {4}\S/.test(line)) break;
    section.push(line);
  }
  const enumAt = section.findIndex((l) => /^ {6}enum:\s*$/.test(l));
  expect(enumAt, 'ErrorCode に enum がありません').toBeGreaterThanOrEqual(0);
  const values: string[] = [];
  for (const line of section.slice(enumAt + 1)) {
    const m = /^ {8}- +([A-Z_]+)\s*$/.exec(line);
    if (!m) break;
    values.push(m[1]!);
  }
  return values;
}

function serversUrl(): string {
  const m = /\nservers:\n {2}- url: *(\S+)/.exec(SPEC);
  expect(m, 'openapi.yaml に servers[0].url がありません').not.toBeNull();
  return m![1]!;
}

describe('@scb/shared の定数', () => {
  it('T1-2: ERROR_CODES の値の集合が openapi.yaml の ErrorCode の enum とちょうど一致する（T1-2-01）', () => {
    const fromSpec = errorCodeEnum();
    expect(fromSpec.length).toBeGreaterThan(0);
    expect([...ERROR_CODES].sort()).toEqual([...fromSpec].sort());
    expect(new Set(ERROR_CODES).size).toBe(ERROR_CODES.length);
  });

  it('T1-2: ERROR_MESSAGES の文言が openapi.yaml の ErrorCode の説明（「- `CODE`（status）: 文言」）とちょうど一致する（Sprint 3 で9コード追加。T1-2-01）', () => {
    const start = SPEC.indexOf('\n    ErrorCode:\n');
    const section = SPEC.slice(start, SPEC.indexOf('\n      enum:', start));
    const fromSpec: Record<string, string> = {};
    for (const m of section.matchAll(/^ {8}- `([A-Z_]+)`（[^）]*）: (.+)$/gm)) fromSpec[m[1]!] = m[2]!.trim();
    expect(Object.keys(fromSpec).sort()).toEqual([...errorCodeEnum()].sort());
    expect({ ...ERROR_MESSAGES }).toEqual(fromSpec);
  });

  it('T1-2: Web 内部の API_UNREACHABLE は ERROR_CODES に含めない（T1-2-01）', () => {
    expect(ERROR_CODES as readonly string[]).not.toContain('API_UNREACHABLE');
  });

  it('T1-2: ErrorCode の型は ERROR_CODES の要素の型と同じ（T1-2-01）', () => {
    expectTypeOf<(typeof ERROR_CODES)[number]>().toEqualTypeOf<ErrorCode>();
  });

  it('T1-2: API_BASE_PATH が openapi.yaml の servers[0].url（/api/v1）と一致する（T1-2-02）', () => {
    expect(serversUrl()).toBe('/api/v1');
    expect(API_BASE_PATH).toBe(serversUrl());
  });
});
