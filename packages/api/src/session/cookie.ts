// セッションの Cookie の発行・消去・読み取り（ADR 0007「Cookie の属性」）
import { API_BASE_PATH } from '@scb/shared';
import type { Context } from 'hono';
import { getCookie, setCookie } from 'hono/cookie';
import type { CookieOptions } from 'hono/utils/cookie';
import { SESSION_MAX_AGE_SEC } from './token';

export const SESSION_COOKIE_NAME = 'scb_session';
/**
 * Cookie ヘッダーに SESSION_COOKIE_NAME の項目があるか（値の正しさは問わない）。
 * 名前を変えた時に正規表現だけ古い名前で残らないよう定数から組み立てる（名前は英数字と _ だけなのでエスケープしない）
 */
const SESSION_COOKIE_IN_HEADER = new RegExp(`(?:^|;)\\s*${SESSION_COOKIE_NAME}\\s*=`);

// Secure と Domain は付けない（http://localhost で動かし、発行したホストだけに送るため）
const BASE_OPTIONS: CookieOptions = { path: API_BASE_PATH, httpOnly: true, sameSite: 'Lax' };

export function writeSessionCookie(c: Context, value: string): void {
  setCookie(c, SESSION_COOKIE_NAME, value, { ...BASE_OPTIONS, maxAge: SESSION_MAX_AGE_SEC });
}

/** 同じ名前・同じ Path で値を空、Max-Age=0 にして上書きする */
export function clearSessionCookie(c: Context): void {
  setCookie(c, SESSION_COOKIE_NAME, '', { ...BASE_OPTIONS, maxAge: 0 });
}

/**
 * 要求の Cookie の値。送られていなければ undefined。
 * 値に Cookie で使えない文字があると hono の解析は読み飛ばすが、「送られてきた（が正しくない）」として扱い消せるよう、
 * ヘッダーに名前があれば空文字を返す
 */
export function readSessionCookie(c: Context): string | undefined {
  const value = getCookie(c, SESSION_COOKIE_NAME);
  if (value !== undefined) {
    return value;
  }
  const header = c.req.header('Cookie') ?? '';
  return SESSION_COOKIE_IN_HEADER.test(header) ? '' : undefined;
}
