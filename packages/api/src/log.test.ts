// errorCode・logError の動きを固定するテスト。受入条件 T1-3-01（cause をたどる処理を共通化しても動作を変えない）
// Sprint 0 には errorCode を直接確かめるテストが無かったため、共通化の前の動きをここで記録する
// （isConnectionError は db/migrate.test.ts の S0-1-29〜S0-1-32・S0-1-41 が引き続き確かめる）
import { afterEach, describe, expect, it, vi } from 'vitest';
import { errorCode, logError } from './log';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('errorCode（共通化の前後で同じ動き）', () => {
  it('T1-3: 例外自身の code を返す（T1-3-01）', () => {
    expect(errorCode(Object.assign(new Error('x'), { code: 'ECONNREFUSED' }))).toBe('ECONNREFUSED');
  });

  it('T1-3: cause をたどって最初に見つかった code を返す（T1-3-01）', () => {
    const root = Object.assign(new Error('root'), { code: '57P01' });
    const top = new Error('top', { cause: new Error('mid', { cause: root }) });
    expect(errorCode(top)).toBe('57P01');
  });

  it('T1-3: 英数字と _ 以外を含む code は返さず、cause をたどり続ける（T1-3-01）', () => {
    const root = Object.assign(new Error('root'), { code: 'ENOTFOUND' });
    const top = Object.assign(new Error('top', { cause: root }), { code: 'bad code: postgres://x' });
    expect(errorCode(top)).toBe('ENOTFOUND');
  });

  it('T1-3: code が無ければ undefined。自分自身を cause に持つ循環でも止まる（T1-3-01）', () => {
    const self = new Error('self') as Error & { cause?: unknown };
    self.cause = self;
    expect(errorCode(self)).toBeUndefined();
    expect(errorCode(new Error('plain'))).toBeUndefined();
    expect(errorCode('文字列')).toBeUndefined();
    expect(errorCode(null)).toBeUndefined();
  });

  it('T1-3: Error でないオブジェクトの code も読む（Sprint 0 の動き）（T1-3-01）', () => {
    expect(errorCode({ code: '42P01' })).toBe('42P01');
  });

  it('T1-3: AggregateError の errors の中の code は読まない（cause だけをたどる Sprint 0 の動き。共通のたどる関数に替えても変えない）（T1-3-01）', () => {
    // isConnectionError は errors もたどるが、errorCode は cause だけをたどる（受入条件 T1-3-01「動作は変えない」）。
    // この動きを変える場合は、受入条件に例外として書き足し、この期待値も変えること
    const withCode = Object.assign(new Error('inner'), { code: 'ECONNREFUSED' });
    expect(errorCode(new Error('top', { cause: new AggregateError([withCode]) }))).toBeUndefined();
    expect(errorCode(new AggregateError([withCode]))).toBeUndefined();
  });
});

describe('logError', () => {
  it('T1-3: 日本語の説明と code（あれば）だけを出し、例外のメッセージを出さない（T1-3-01）', () => {
    const lines: string[] = [];
    vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      lines.push(args.map(String).join(' '));
    });
    logError(
      '接続に失敗しました',
      new Error('postgres://scb@db/scb', { cause: Object.assign(new Error('c'), { code: 'ECONNREFUSED' }) }),
    );
    logError('想定外の例外です', new Error('postgres://scb@db/scb'));
    expect(lines).toEqual(['接続に失敗しました（code: ECONNREFUSED）', '想定外の例外です']);
  });
});
