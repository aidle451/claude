// readSessionCookie（要求の Cookie からセッションの値を読む）のテスト。開発 api C2 §6-1 の依頼、コードレビュー C1 の提案
// 期待の根拠: ADR 0007「Cookie の属性」（名前は scb_session）、「ログインの確認と 401」
// （Cookie が無い → 消さずに 401、Cookie があり正しくない → 消して 401）。
// 値が Cookie で使えない文字を含み hono の解析が読み飛ばす場合も「送られてきた」として扱う（空文字）ことを、
// 名前を SESSION_COOKIE_NAME から組み立てた要求で確かめる（正規表現が定数に追従しないと失敗する）。
// テストの値は Cookie の中身として意味を持たない短い文字だけを使う
import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { SESSION_COOKIE_NAME, readSessionCookie } from './cookie';

const NAME = SESSION_COOKIE_NAME;

/** Cookie ヘッダーを付けて readSessionCookie を呼び、その結果を返す（undefined は null で返す） */
async function read(cookieHeader?: string): Promise<string | null> {
  const app = new Hono();
  app.get('/', (c) => c.json({ v: readSessionCookie(c) ?? null }));
  const headers: Record<string, string> = cookieHeader === undefined ? {} : { Cookie: cookieHeader };
  const res = await app.request('/', { headers });
  return ((await res.json()) as { v: string | null }).v;
}

describe('readSessionCookie（S1-1-04・S1-1-10 の補強。Cookie の有無で消すかどうかが分かれる）', () => {
  it('Cookie の名前は ADR 0007 のとおり scb_session', () => {
    expect(SESSION_COOKIE_NAME).toBe('scb_session');
  });

  it('Cookie ヘッダーが無ければ undefined', async () => {
    expect(await read()).toBeNull();
  });

  it('他の名前の Cookie だけなら undefined', async () => {
    expect(await read('other=v')).toBeNull();
    expect(await read(`x${NAME}=v`)).toBeNull();
    expect(await read(`${NAME}x=v`)).toBeNull();
    expect(await read(`x${NAME}=a\\b`)).toBeNull();
    expect(await read(`${NAME}x=a\\b`)).toBeNull();
  });

  it('値が正しい形ならその値を返す', async () => {
    expect(await read(`${NAME}=v1`)).toBe('v1');
    expect(await read(`other=x; ${NAME}=v2`)).toBe('v2');
  });

  it('値が Cookie で使えない文字を含んでも（hono が読み飛ばしても）、名前があれば空文字（消す対象）', async () => {
    expect(await read(`${NAME}=a\\b`)).toBe('');
    expect(await read(`${NAME}=a"b`)).toBe('');
    expect(await read(`other=x; ${NAME}=a\\b`)).toBe('');
    expect(await read(`other=x;${NAME}=a\\b`)).toBe('');
    expect(await read(` ${NAME} = a\\b`)).toBe('');
  });

  it('値が空でも名前があれば空文字', async () => {
    expect(await read(`${NAME}=`)).toBe('');
  });

  it('名前が別の Cookie の値の中に現れるだけなら undefined', async () => {
    expect(await read(`other=${NAME}`)).toBeNull();
  });
});
