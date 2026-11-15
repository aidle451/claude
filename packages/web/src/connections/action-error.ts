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

/**
 * 返事・取り消し・賛否の相手の申請・誘いがもう返事待ちでない（409 の NOT_PENDING・ALREADY_VOTED）か、もう無い（404）か。
 * どちらも関係がもう変わっていたので、最新の状態を静かに取り直す（connections.md §10.1・notifications.md §10.3。T5-3）
 */
export function isAlreadySettled(err: unknown, codes: readonly string[]): boolean {
  const { code, status } = errorCode(err);
  return status === 404 || codes.includes(code);
}

export function isUnreachable(err: unknown): boolean {
  return errorCode(err).code === API_UNREACHABLE;
}
