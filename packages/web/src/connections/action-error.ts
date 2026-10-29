// 申請・返事・賛否の操作の失敗を、画面に出す形（主文言と補足）にそろえる（connections.md §2.3・§2.4・§6.2、notifications.md §8.4）
import { API_UNREACHABLE, ApiClientError } from '../api/client';
import { statusFromError } from '../connection-status';

/** 項目・欄のエラー（主文言と補足） */
export type ActionError = { message: string; hint: string | null };

export const RETRY_LATER_HINT = 'しばらくしてから、もう一度押してください';

/** 応答のコードと HTTP の状態（ApiClientError でなければ空と 0） */
export function errorCode(err: unknown): { code: string; status: number } {
  return err instanceof ApiClientError ? { code: err.code, status: err.status } : { code: '', status: 0 };
}

/** 主文言＝応答の message。403・404 は補足なし、それ以外は「しばらくしてから…」（notifications.md §3.4） */
export function retryLaterError(err: unknown): ActionError {
  const { status } = errorCode(err);
  return { message: statusFromError(err).message, hint: status === 403 || status === 404 ? null : RETRY_LATER_HINT };
}

/** 応答の message だけ（補足なし） */
export function plainError(err: unknown): ActionError {
  return { message: statusFromError(err).message, hint: null };
}

export function isUnreachable(err: unknown): boolean {
  return errorCode(err).code === API_UNREACHABLE;
}
