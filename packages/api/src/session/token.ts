// セッションの Cookie の値の作成と検証（ADR 0007「Cookie の値」）
// 中身は「id.有効期限（UNIX 秒）」で、その両方を HMAC-SHA256 で署名して後ろに「.署名」を付ける。
// 有効期限も署名の対象に含めるので、数字だけを書き換えて期限を延ばすことはできない
import { createHmac, timingSafeEqual } from 'node:crypto';
import { LOWER_UUID } from '../uuid';

/** Cookie の有効期間（秒）。Cookie の Max-Age と中身の有効期限の両方に使う */
export const SESSION_MAX_AGE_SEC = 604800;

/** 有効期限は先頭が 0 でない整数だけ（1.5・abc・空・符号付きは正しくない） */
const UNIX_SECONDS = /^[1-9][0-9]*$/;

function signPayload(hmacKey: string, payload: string): string {
  return createHmac('sha256', hmacKey).update(payload).digest('base64url');
}

/** 署名を定数時間で比べる（長さが違えば比べるまでもなく不一致） */
function sameSignature(actual: string, expected: string): boolean {
  const a = Buffer.from(actual);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** ピア id（小文字）の Cookie の値を作る。有効期限は発行時刻 + SESSION_MAX_AGE_SEC */
export function issueSessionToken(hmacKey: string, peerId: string, nowMs: number): string {
  const exp = Math.floor(nowMs / 1000) + SESSION_MAX_AGE_SEC;
  const payload = `${peerId}.${exp}`;
  return `${payload}.${signPayload(hmacKey, payload)}`;
}

/**
 * Cookie の値を検証し、正しければピア id を返す。正しくなければ undefined（理由は区別しない）。
 * DB には問い合わせない（ADR 0007: 形の正しくない id を問い合わせに渡さない）
 */
export function verifySessionToken(hmacKey: string, value: string, nowMs: number): string | undefined {
  const parts = value.split('.');
  if (parts.length !== 3 || parts.some((part) => part === '')) {
    return undefined;
  }
  const [id, exp, signature] = parts as [string, string, string];
  if (!sameSignature(signature, signPayload(hmacKey, `${id}.${exp}`))) {
    return undefined;
  }
  // id は発行する形（小文字の正規形の uuid）だけ。大文字は発行しないので受け付けない（S1-1-10 (8)）
  if (!LOWER_UUID.test(id) || !UNIX_SECONDS.test(exp)) {
    return undefined;
  }
  // ちょうど期限の時刻で期限切れ（受入条件 S1-1-11）
  if (Number(exp) * 1000 <= nowMs) {
    return undefined;
  }
  return id;
}
