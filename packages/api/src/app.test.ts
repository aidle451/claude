// 全パス共通のエラー応答（404 / 500）のテスト。受入条件 S0-1-42, 43（ADR 0005、spec/openapi.yaml の info.description）
import { inspect } from 'node:util';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from './app';

const NOT_FOUND_BODY = '{"code":"NOT_FOUND","message":"指定されたAPIは存在しません"}';
const INTERNAL_ERROR_BODY = '{"code":"INTERNAL_ERROR","message":"サーバーでエラーが発生しました"}';

/** 例外のメッセージ。応答の本文・ログに出てはいけない */
const THROWN_DETAIL = '内部の詳細 postgres://scb@db:5432/scb';

afterEach(() => {
  vi.restoreAllMocks();
});

/**
 * console の各出力と process.stderr.write を集める（後始末は afterEach の restoreAllMocks）。
 * オブジェクトに包まれた例外（例 console.error('…', { err })）も実際の出力と同じく中身まで文字列にするため、
 * String() ではなく util.inspect を使う
 */
function collectLogs(): string[] {
  const logged: string[] = [];
  const collect = (...args: unknown[]) => {
    logged.push(args.map((a) => (typeof a === 'string' ? a : inspect(a, { depth: 5 }))).join(' '));
  };
  for (const method of ['error', 'warn', 'log', 'info', 'debug'] as const) {
    vi.spyOn(console, method).mockImplementation(collect);
  }
  vi.spyOn(process.stderr, 'write').mockImplementation(((chunk: unknown) => {
    logged.push(typeof chunk === 'string' ? chunk : Buffer.from(chunk as Uint8Array).toString('utf8'));
    return true;
  }) as typeof process.stderr.write);
  return logged;
}

describe('共通のエラー応答', () => {
  it('S0-1: 未定義のパスは404で、本文がちょうど NOT_FOUND の Error 形式（S0-1-42）', async () => {
    const res = await createApp({ checkDb: async () => true }).request('/api/v1/unknown');
    expect(res.status).toBe(404);
    expect(res.headers.get('content-type') ?? '').toMatch(/^application\/json/);
    expect(await res.text()).toBe(NOT_FOUND_BODY);
  });

  it('S0-1: ベースパスの外の未定義のパスも404で NOT_FOUND の Error 形式（S0-1-42）', async () => {
    const res = await createApp({ checkDb: async () => true }).request('/unknown');
    expect(res.status).toBe(404);
    expect(res.headers.get('content-type') ?? '').toMatch(/^application\/json/);
    expect(await res.text()).toBe(NOT_FOUND_BODY);
  });

  it('S0-1: 捕捉されない例外は500で、本文がちょうど INTERNAL_ERROR の Error 形式（例外のメッセージを含めない）（S0-1-43）', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const app = createApp({ checkDb: async () => true });
    // テスト用に例外を投げるルートを追加する（createApp の戻り値は Hono。ルートは絶対パスで足す）
    app.get('/api/v1/test-throw', () => {
      throw new Error(THROWN_DETAIL);
    });
    const res = await app.request('/api/v1/test-throw');
    expect(res.status).toBe(500);
    expect(res.headers.get('content-type') ?? '').toMatch(/^application\/json/);
    const body = await res.text();
    expect(body).toBe(INTERNAL_ERROR_BODY);
    expect(body).not.toContain('postgres://');
  });

  it('S0-1: 捕捉されない例外のログに例外のメッセージ（接続 URL を含みうる）を出さない（ADR 0005・0006）（S0-1-43）', async () => {
    const logged = collectLogs();
    const app = createApp({ checkDb: async () => true });
    app.get('/api/v1/test-throw', () => {
      throw new Error(THROWN_DETAIL);
    });
    const res = await app.request('/api/v1/test-throw');
    expect(res.status).toBe(500);
    // ADR 0005: 捕捉されない例外は日本語メッセージと code をログに出す。何も出していないと下の確認が素通りになる
    expect(logged.length, '捕捉されない例外のログが1件も出ていない（ADR 0005）').toBeGreaterThan(0);
    expect(logged.join('\n')).not.toContain('postgres://');
  });
});
