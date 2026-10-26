// 例外の cause をたどる共通の関数のテスト。受入条件 T1-3-02
//
// 関数の名前と置き場所は仕様に無いため、仮に packages/api/src/error-chain.ts の
// errorChain(err: unknown): unknown[]（たどった例外を、最初の例外から順に1回ずつ並べた配列）とする（報告に記載）
// errorCode（log.ts）と isConnectionError（db/migrate.ts）はこの関数を使う形に共通化する（T1-3-01・T1-3-03）
import { describe, expect, it } from 'vitest';
import { errorChain } from './error-chain';

/** 結果のうち Error の数を数える（同じ例外が2回入っていないかの確認用） */
function countOf(list: unknown[], target: unknown): number {
  return list.filter((x) => x === target).length;
}

describe('errorChain', () => {
  it('T1-3: cause の連鎖を最初から順に1回ずつたどる（T1-3-02）', () => {
    const root = Object.assign(new Error('root'), { code: 'ECONNREFUSED' });
    const mid = new Error('mid', { cause: root });
    const top = new Error('top', { cause: mid });
    const chain = errorChain(top);
    expect(chain[0]).toBe(top);
    for (const e of [top, mid, root]) {
      expect(countOf(chain, e)).toBe(1);
    }
    expect(chain.indexOf(mid)).toBeLessThan(chain.indexOf(root));
  });

  it('T1-3: AggregateError の errors もたどる（T1-3-02）', () => {
    const a = new Error('a');
    const b = Object.assign(new Error('b'), { code: 'ECONNREFUSED' });
    const agg = new AggregateError([a, b], 'agg');
    const top = new Error('top', { cause: agg });
    const chain = errorChain(top);
    for (const e of [top, agg, a, b]) {
      expect(countOf(chain, e)).toBe(1);
    }
  });

  it('T1-3: 自分自身を cause に持つ循環でも無限ループせず、1回だけ入る（T1-3-02）', () => {
    const self = new Error('self') as Error & { cause?: unknown };
    self.cause = self;
    const chain = errorChain(self);
    expect(countOf(chain, self)).toBe(1);
  });

  it('T1-3: 2つの例外が互いを cause に持つ循環でも止まる（T1-3-02）', () => {
    const x = new Error('x') as Error & { cause?: unknown };
    const y = new Error('y', { cause: x });
    x.cause = y;
    const chain = errorChain(x);
    expect(countOf(chain, x)).toBe(1);
    expect(countOf(chain, y)).toBe(1);
  });

  it('T1-3: cause が Error でない値（文字列・null）でも例外を投げずに終わる（T1-3-02）', () => {
    const withString = new Error('s', { cause: '文字列の cause' });
    const withNull = new Error('n', { cause: null });
    expect(() => errorChain(withString)).not.toThrow();
    expect(() => errorChain(withNull)).not.toThrow();
    expect(countOf(errorChain(withString), withString)).toBe(1);
    expect(countOf(errorChain(withNull), withNull)).toBe(1);
    expect(errorChain(withNull)).not.toContain(null);
  });

  it('T1-3: 例外でない値（undefined・文字列）を渡しても例外を投げない（T1-3-02）', () => {
    expect(() => errorChain(undefined)).not.toThrow();
    expect(() => errorChain('x')).not.toThrow();
  });
});
