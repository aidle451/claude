// 業務上のエラーの例外（ADR 0005 Sprint 1 追記の #1）
// ルートの処理はこの例外を投げ、応答への変換は onError（error-response.ts）にまとめる
import { ERROR_MESSAGES, type ErrorCode } from '@scb/shared';
import type { ContentfulStatusCode } from 'hono/utils/http-status';

/** status・code を持つ業務上のエラー。code は生成された ErrorCode に縛る（enum に無いコードは型エラー） */
export class AppError extends Error {
  override name = 'AppError';

  constructor(
    readonly status: ContentfulStatusCode,
    readonly code: ErrorCode,
    message: string = ERROR_MESSAGES[code],
  ) {
    super(message);
  }
}
