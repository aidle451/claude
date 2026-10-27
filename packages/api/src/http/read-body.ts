// 本文を上限のバイト数までしか読まずに文字列にする（ADR 0005「本文の大きさの上限」、受入条件 S1-1-18・S1-1-05 (7)）
import { ERROR_CODE } from '@scb/shared';
import { AppError } from '../errors';

/** 上限を超えた時の例外。onError で 413 REQUEST_REJECTED になり、業務上のエラーなのでログを出さない（T1-1-06） */
function tooLarge(): AppError {
  return new AppError(413, ERROR_CODE.REQUEST_REJECTED);
}

/**
 * 本文を読む途中で読み取りが失敗した時の例外（送り手の切断など）。
 * 利用者側で起きる想定内の出来事なので、500 とログにせず業務上のエラーの 400 にする（ADR 0005 サイクル3 追記、T1-1-06）
 */
function unreadable(): AppError {
  return new AppError(400, ERROR_CODE.VALIDATION_ERROR);
}

/**
 * バイト列を UTF-8 として厳密に文字にする。正しくない並びは 400（ADR 0005 Sprint 2 サイクル2 追記、受入条件 PG-2-11）。
 * 置き換え文字にして受け付けると、編集・削除の無い名前などに壊れた文字が残り直せないため断る。
 * charset のパラメータは見ない（どの値でも UTF-8 として読む）。先頭の BOM は既定どおり落とす。
 * 正しくない並びは送り手の入力の誤りなので、業務上のエラーの 400 に包みログは出さない
 */
function decodeUtf8(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw unreadable();
  }
}

/** 本文の長さのヘッダーの値（数字だけの時）。無い・数字でない時は undefined（読みながら数える側に任せる） */
function declaredLength(req: Request): number | undefined {
  const value = req.headers.get('content-length');
  return value !== null && /^[0-9]+$/.test(value) ? Number(value) : undefined;
}

/** かたまりを1つ読む。読み取りそのものの失敗（送り手の切断など）だけを 400 に包む */
async function readChunk(reader: ReadableStreamDefaultReader<Uint8Array>) {
  try {
    return await reader.read();
  } catch {
    throw unreadable();
  }
}

/** 読んだかたまりを1つのバイト列につなげる */
function concat(chunks: Uint8Array[], size: number): Uint8Array {
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

/**
 * 本文を UTF-8 のバイト数で maxBytes まで読み、文字列にして返す。超えたら 413 の例外を投げる。
 * - 長さのヘッダーが上限を超えていれば、読まずにすぐ 413
 * - ヘッダーがあってもなくても、実際に読んだバイト数を数える（ヘッダーが実際の本文より小さい要求でも上限を守るため）
 * - 上限を超えた時点で読むのをやめる（残りは @hono/node-server が応答の後に捨てる）
 * - 読む途中で読み取りが失敗したら 400。包むのは reader.read() の失敗だけで、getReader() の失敗（すでに読まれた本文など）は
 *   プログラムの誤りなので包まず 500・ログありのままにする
 * - 文字への変換は読み終えてから1回で行う。大きさの確認が先なので、上限超えは正しくない並びを含んでいても 413。
 *   チャンクの境目で分かれた多バイト文字も正しく読め、最後が文字の途中で終わる本文は 400 になる
 * - UTF-8 として正しくない並びは 400、先頭の BOM は落とす
 * 本文が無ければ空文字
 */
export async function readBodyText(req: Request, maxBytes: number): Promise<string> {
  const declared = declaredLength(req);
  if (declared !== undefined && declared > maxBytes) {
    throw tooLarge();
  }
  if (req.body === null) {
    return '';
  }
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  // 読み手の解放は、最後まで読んだ・上限を超えた・読み取りが失敗した、のどれでもここ1か所で行う
  try {
    for (;;) {
      const { done, value } = await readChunk(reader);
      if (done) {
        break;
      }
      size += value.byteLength;
      if (size > maxBytes) {
        throw tooLarge();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return decodeUtf8(concat(chunks, size));
}
