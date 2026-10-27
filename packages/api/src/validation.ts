// 入力（パス・クエリ・本文）の検証。失敗は 400 VALIDATION_ERROR（ADR 0005: zod の失敗は onError に頼らず業務上のエラーにする）
import { ERROR_CODE } from '@scb/shared';
import { z } from 'zod';
import { AppError } from './errors';
import { ANY_CASE_UUID } from './uuid';

/** 入力で受け付ける id の形（openapi の UuidInput。大文字・小文字を問わない）。以後は小文字にそろえて使う */
const uuidInput = z
  .string()
  .regex(ANY_CASE_UUID)
  .transform((id) => id.toLowerCase());

/** ピアの id の形（openapi の PeerIdInput）。今は uuid と同じ形で、ピアの id だけ形を変える時はここを替える */
const peerIdInput = uuidInput;

/** POST /session の本文。peerId 以外のプロパティは無視する（zod の object は未知のキーを落とす） */
const createSessionBody = z.object({ peerId: peerIdInput });

/** POST /peer-groups/{id}/invitations の本文。peerId 以外のプロパティは無視する */
const createInvitationBody = z.object({ peerId: peerIdInput });

/** POST /notifications/read の本文。1〜100 個の uuid。同じ id を2回以上含めてもよい（openapi） */
const markReadBody = z.object({ ids: z.array(uuidInput).min(1).max(100) });

/** depth は 1文字の 1〜3 だけ（01・1.5・空文字などは不正） */
const depthText = z
  .string()
  .regex(/^[1-3]$/)
  .transform(Number);

export const DEFAULT_DEPTH = 2;

function invalid(): AppError {
  return new AppError(400, ERROR_CODE.VALIDATION_ERROR);
}

/** パスの id（ピアグループ・誘いなど。uuid の形）を小文字にして返す */
export function parseUuid(value: string): string {
  const result = uuidInput.safeParse(value);
  if (!result.success) {
    throw invalid();
  }
  return result.data;
}

/** クエリの depth（同じ名前の値をすべて受け取る）。省略なら既定値、2回以上の指定は不正 */
export function parseDepth(values: string[] | undefined): number {
  if (values === undefined || values.length === 0) {
    return DEFAULT_DEPTH;
  }
  if (values.length > 1) {
    throw invalid();
  }
  const result = depthText.safeParse(values[0]);
  if (!result.success) {
    throw invalid();
  }
  return result.data;
}

/** パスのピアの id。今は uuid と同じ形だが、読む側で何の id かが分かるよう、ピアの id はこちらを使う */
export const parsePeerId = parseUuid;

/**
 * JSON の本文を解析する。
 * Content-Type のメディアタイプが application/json でない本文は受け付けない（フォームからの単純な POST を通さない。ADR 0007）。
 * charset などのパラメータは無視して比べる。壊れた JSON・本文なしも入力の誤り（500 にしない。T1-1）
 */
export function parseJsonBody(contentType: string | undefined, rawBody: string): unknown {
  const mediaType = (contentType ?? '').split(';')[0]!.trim().toLowerCase();
  if (mediaType !== 'application/json') {
    throw invalid();
  }
  try {
    return JSON.parse(rawBody) as unknown;
  } catch {
    throw invalid();
  }
}

/** zod の検証。失敗は 400 */
function parseWith<T>(schema: z.ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) {
    throw invalid();
  }
  return result.data;
}

/** POST /session の本文を検証して小文字の id を返す */
export function parseCreateSession(contentType: string | undefined, rawBody: string): string {
  return parseWith(createSessionBody, parseJsonBody(contentType, rawBody)).peerId;
}

/** POST /peer-groups/{id}/invitations の本文を検証して、誘う相手の小文字の id を返す */
export function parseCreateInvitation(contentType: string | undefined, rawBody: string): string {
  return parseWith(createInvitationBody, parseJsonBody(contentType, rawBody)).peerId;
}

/** POST /notifications/read の本文を検証して、重複を除いた小文字の id を返す */
export function parseMarkRead(contentType: string | undefined, rawBody: string): string[] {
  return [...new Set(parseWith(markReadBody, parseJsonBody(contentType, rawBody)).ids)];
}
