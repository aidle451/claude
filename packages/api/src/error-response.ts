// 例外から応答への変換（ADR 0005 Sprint 1 追記「例外から応答への変換（onError）」の表）
import { ERROR_CODE, type ErrorCode } from '@scb/shared';
import { HTTPException } from 'hono/http-exception';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { isConnectionError } from './db/connection-error';
import { AppError } from './errors';

export type ErrorResponse = {
  status: ContentfulStatusCode;
  code: ErrorCode;
  /** ログに出す日本語の説明。想定内の 4xx（利用者の入力による）は undefined でログを出さない */
  log?: string;
};

/** Hono の 4xx の例外の status から code を決める（表の #2〜#5） */
function codeOfHttp4xx(status: number): ErrorCode {
  switch (status) {
    case 400:
      return ERROR_CODE.VALIDATION_ERROR;
    case 401:
      return ERROR_CODE.UNAUTHENTICATED;
    case 404:
      return ERROR_CODE.NOT_FOUND;
    default:
      return ERROR_CODE.REQUEST_REJECTED;
  }
}

/**
 * 例外を status・code に変換する。本文の message は code ごとの固定の文言にし、例外のメッセージや
 * HTTPException の独自の応答（res）は使わない（英語の文言や接続 URL を利用者に見せないため）
 */
export function toErrorResponse(err: unknown): ErrorResponse {
  if (err instanceof AppError) {
    // 業務上のエラーはアプリが意図して返すもの（存在しないピア、マイグレーション未完了の 503 など）なのでログを出さない
    return { status: err.status, code: err.code };
  }
  if (err instanceof HTTPException) {
    if (err.status >= 400 && err.status < 500) {
      return { status: err.status as ContentfulStatusCode, code: codeOfHttp4xx(err.status) };
    }
    // Hono の 5xx はサーバー側の不具合なので、原因を追えるようログを出す（ADR 0005 #6）
    return {
      status: 500,
      code: ERROR_CODE.INTERNAL_ERROR,
      log: 'リクエストの処理中にサーバー側のエラーが発生しました',
    };
  }
  if (isConnectionError(err)) {
    return { status: 503, code: ERROR_CODE.DB_UNAVAILABLE, log: 'データベースに接続できないため 503 を返しました' };
  }
  return { status: 500, code: ERROR_CODE.INTERNAL_ERROR, log: '捕捉されない例外が発生しました' };
}
