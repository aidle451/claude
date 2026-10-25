// 環境変数の検証（loadEnv）のテスト。受入条件 S0-1-12〜14, 33, 39, 40（ADR 0006）
// 値はすべて8文字未満の仮の値を使う（CLAUDE.md「禁止・注意」）
import { describe, expect, it } from 'vitest';
import { loadEnv } from './env';

/** 日本語（ひらがな・カタカナ・漢字）を含むか */
const JAPANESE = /[ぁ-んァ-ヶ一-龠]/;

/** 例外を投げさせて Error を取り出す（投げなければテストを失敗させる） */
function catchError(fn: () => unknown): Error {
  try {
    fn();
  } catch (err) {
    expect(err).toBeInstanceOf(Error);
    return err as Error;
  }
  throw new Error('例外が発生しませんでした');
}

describe('loadEnv', () => {
  it('S0-1: DATABASE_URL が無いと、DATABASE_URL を含む日本語のエラーになる（S0-1-12）', () => {
    const err = catchError(() => loadEnv({ SESSION_SECRET: 'x' }));
    expect(err.message).toContain('DATABASE_URL');
    expect(err.message).toMatch(JAPANESE);
  });

  it('S0-1: 何も無いと、不足している DATABASE_URL と SESSION_SECRET の両方をまとめてエラーに含める（S0-1-13）', () => {
    const err = catchError(() => loadEnv({}));
    expect(err.message).toContain('DATABASE_URL');
    expect(err.message).toContain('SESSION_SECRET');
    expect(err.message).toMatch(JAPANESE);
  });

  it('S0-1: 空文字は未設定として扱い、DATABASE_URL と SESSION_SECRET の両方をエラーに含める（S0-1-33）', () => {
    const err = catchError(() => loadEnv({ DATABASE_URL: '', SESSION_SECRET: '' }));
    expect(err.message).toContain('DATABASE_URL');
    expect(err.message).toContain('SESSION_SECRET');
    expect(err.message).toMatch(JAPANESE);
  });

  it('S0-1: PORT が未指定なら数値の 3000（S0-1-14）', () => {
    const env = loadEnv({ DATABASE_URL: 'postgres://x', SESSION_SECRET: 'x' });
    expect(env.PORT).toBe(3000);
    expect(typeof env.PORT).toBe('number');
    expect(env.DATABASE_URL).toBe('postgres://x');
    expect(env.SESSION_SECRET).toBe('x');
  });

  it('S0-1: PORT が空文字なら例外にならず数値の 3000（空文字は未設定扱い）（S0-1-39）', () => {
    const env = loadEnv({ DATABASE_URL: 'postgres://x', SESSION_SECRET: 'x', PORT: '' });
    expect(env.PORT).toBe(3000);
    expect(typeof env.PORT).toBe('number');
  });

  it('S0-1: PORT が数値でない値なら、PORT を含み値を含まない日本語のエラー（S0-1-40）', () => {
    const err = catchError(() =>
      loadEnv({ DATABASE_URL: 'postgres://x', SESSION_SECRET: 'x', PORT: 'abc' }),
    );
    expect(err.message).toContain('PORT');
    expect(err.message).not.toContain('abc');
    expect(err.message).toMatch(JAPANESE);
  });

  // ADR 0006: PORT は 1〜65535 の整数。範囲外・小数・負数は拒否する
  it.each(['0', '65536', '3000.5', '-1'])(
    'S0-1: PORT が範囲外・整数でない値（%s）なら、PORT を含み値を含まない日本語のエラー（S0-1-40）',
    (port) => {
      const err = catchError(() =>
        loadEnv({ DATABASE_URL: 'postgres://x', SESSION_SECRET: 'x', PORT: port }),
      );
      expect(err.message).toContain('PORT');
      // 値が数字だけのため、範囲の説明（例「1〜65535」）の一部と誤って一致しないよう、前後が数字・小数点・符号でない独立した値として探す
      const escaped = port.replace(/[.-]/g,'\\$&');
      expect(err.message).not.toMatch(new RegExp(`(^|[^0-9.\\-])${escaped}($|[^0-9.])`));
      expect(err.message).toMatch(JAPANESE);
    },
  );

  it.each([
    ['1', 1],
    ['65535', 65535],
    ['8080', 8080],
  ])('S0-1: PORT が範囲内の整数（%s）なら、その数値を返す（S0-1-14・S0-1-40）', (port, expected) => {
    const env = loadEnv({ DATABASE_URL: 'postgres://x', SESSION_SECRET: 'x', PORT: port });
    expect(env.PORT).toBe(expected);
    expect(typeof env.PORT).toBe('number');
  });

  // PORT は数字だけを受け付ける。16進・指数・小数点付き・前後の空白付きの表記は、数値に直せても拒否する（R2レビュー提案3）
  it.each(['0x10', '1e3', '3000.0', ' 3000', '3000 ', '+3000'])(
    'S0-1: PORT が数字だけでない表記（"%s"）なら、PORT を含む日本語のエラー（R2レビュー提案3）（S0-1-47）',
    (port) => {
      const err = catchError(() =>
        loadEnv({ DATABASE_URL: 'postgres://x', SESSION_SECRET: 'x', PORT: port }),
      );
      expect(err.message).toContain('PORT');
      expect(err.message).toMatch(JAPANESE);
    },
  );

  it('S0-1: PORT が先頭に 0 の付いた数字だけ（"03000"）なら 3000 として受け付ける（数字だけの判定で拒否しすぎない）（R2レビュー提案3）（S0-1-47）', () => {
    const env = loadEnv({ DATABASE_URL: 'postgres://x', SESSION_SECRET: 'x', PORT: '03000' });
    expect(env.PORT).toBe(3000);
  });

  // 空白だけの値は未設定として扱う（Sprint 1 で SESSION_SECRET を Cookie の署名に使う前に締める）（R2レビュー提案3）
  it.each([' ', '   ', '\t'])(
    'S0-1: DATABASE_URL が空白だけ（%j）なら未設定として扱い、DATABASE_URL を含む日本語のエラー（R2レビュー提案3）（S0-1-47）',
    (blank) => {
      const err = catchError(() => loadEnv({ DATABASE_URL: blank, SESSION_SECRET: 'x' }));
      expect(err.message).toContain('DATABASE_URL');
      expect(err.message).not.toContain('SESSION_SECRET');
      expect(err.message).toMatch(JAPANESE);
    },
  );

  it.each([' ', '   ', '\t'])(
    'S0-1: SESSION_SECRET が空白だけ（%j）なら未設定として扱い、SESSION_SECRET を含む日本語のエラー（R2レビュー提案3）（S0-1-47）',
    (blank) => {
      const err = catchError(() => loadEnv({ DATABASE_URL: 'postgres://x', SESSION_SECRET: blank }));
      expect(err.message).toContain('SESSION_SECRET');
      expect(err.message).not.toContain('DATABASE_URL');
      expect(err.message).toMatch(JAPANESE);
    },
  );

  it('S0-1: DATABASE_URL と SESSION_SECRET がどちらも空白だけなら、両方をまとめてエラーに含める（R2レビュー提案3）（S0-1-47）', () => {
    const err = catchError(() => loadEnv({ DATABASE_URL: ' ', SESSION_SECRET: ' ' }));
    expect(err.message).toContain('DATABASE_URL');
    expect(err.message).toContain('SESSION_SECRET');
    expect(err.message).toMatch(JAPANESE);
  });

  it('S0-1: エラーメッセージに渡した変数の値を含めない（ADR 0006）（S0-1-12）', () => {
    // DATABASE_URL が無いときに、SESSION_SECRET の値がメッセージに出ないこと
    const err = catchError(() => loadEnv({ SESSION_SECRET: 'zq7' }));
    expect(err.message).not.toContain('zq7');
  });
});
