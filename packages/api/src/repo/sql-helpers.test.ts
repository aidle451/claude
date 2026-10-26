// uuidArray（uuid の配列を1つの SQL 引数にする部品）のテスト。開発 api C2 §6-1 の依頼、コードレビュー C1 の提案
// 期待の根拠: data-model（id は uuid。DB から読んだ id は小文字の正規形）と ADR 0007「id の形を確かめる前に id を DB の問い合わせに渡さない」。
// `,` や `}` を含む値で配列の要素を増やせないこと、正規形（小文字）でない値をプログラムの誤りとして拒むことを確かめる。
// 「例外にする」こと自体は仕様（openapi・受入条件）に書かれておらず、C2 開発の設計判断（報告に記載）
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDb } from '../test/db';
import { uuidArray } from './sql-helpers';

const ID1 = '3b1f6c2e-8a4d-4e7b-9f10-5c2d7e8a9b01';
const ID2 = '7d2e9a41-5b3c-4f6d-8e21-0a9b8c7d6e02';

let testDb: Awaited<ReturnType<typeof createTestDb>>;

beforeAll(async () => {
  testDb = await createTestDb();
});

afterAll(async () => {
  await testDb?.pool.end();
});

/** uuidArray の結果を DB で展開し、要素を文字列で返す */
async function unnest(ids: readonly string[]): Promise<string[]> {
  const result = await testDb.db.execute(sql`SELECT x::text AS id FROM unnest(${uuidArray(ids)}) AS x`);
  return (result.rows as { id: string }[]).map((r) => r.id);
}

describe('uuidArray（S1-2・S1-3 の問い合わせの部品。受入条件の補強）', () => {
  it('小文字の uuid の配列は、そのままの要素数・順序で uuid[] として DB に渡る', async () => {
    await expect(unnest([ID1, ID2])).resolves.toEqual([ID1, ID2]);
    await expect(unnest([ID1])).resolves.toEqual([ID1]);
  });

  it('空の配列は要素0の uuid[] になる（例外にしない）', async () => {
    await expect(unnest([])).resolves.toEqual([]);
  });

  it('大文字を含む uuid は例外（正規形でない値はプログラムの誤り）', () => {
    expect(() => uuidArray([ID1.toUpperCase()])).toThrow();
    expect(() => uuidArray([ID1, `${ID2.slice(0, 35)}B`])).toThrow();
  });

  it('`,` を含む値は例外（配列の要素を増やせない）', () => {
    expect(() => uuidArray([`${ID1},${ID2}`])).toThrow();
    expect(() => uuidArray([ID1, `${ID2},`])).toThrow();
  });

  it('`{` `}` `"` や空白を含む値、空文字、uuid でない値は例外', () => {
    for (const bad of [`${ID1}}`, `{${ID1}`, `"${ID1}"`, ` ${ID1}`, `${ID1} `, '', 'abc', `${ID1}\n`]) {
      expect(() => uuidArray([ID1, bad]), JSON.stringify(bad)).toThrow();
    }
  });

  it('正しい要素の後ろに不正な要素が1つでもあれば例外（先頭だけを確かめない）', () => {
    expect(() => uuidArray([ID1, ID2, 'x'])).toThrow();
  });
});
