// 接続状態の判定。主文言は状態を作る時に決め、描画側では置き換えない（UI 仕様 §6）
import { ERROR_CODE } from '@scb/shared';
import { API_UNREACHABLE, ApiClientError, UNREACHABLE_MESSAGE } from './api/client';

export type ConnectionStatus =
  | { kind: 'checking' }
  | { kind: 'ok' }
  | { kind: 'db-error'; message: string }
  | { kind: 'api-error'; message: string };

/** 失敗を表す状態（ログイン後の各場所でも、この2つの見た目で出す。errors.md §2） */
export type ErrorStatus = Extract<ConnectionStatus, { kind: 'db-error' | 'api-error' }>;

const DB_ERROR_MESSAGE = 'データベースに接続できません';
const API_ERROR_MESSAGE = UNREACHABLE_MESSAGE;

/** 主文言を空にしないため、前後の空白を除いて0文字なら既定の文言にする（S0-1-38） */
function orDefault(message: string, fallback: string): string {
  return message.trim() === '' ? fallback : message;
}

/** 失敗（どんな例外でも）を表示する状態に変える。「確認中…」のまま止めないため例外を選ばない */
export function statusFromError(err: unknown): ErrorStatus {
  if (!(err instanceof ApiClientError)) return { kind: 'api-error', message: API_ERROR_MESSAGE };
  if (err.code === ERROR_CODE.DB_UNAVAILABLE) {
    return { kind: 'db-error', message: orDefault(err.message, DB_ERROR_MESSAGE) };
  }
  if (err.code === API_UNREACHABLE) return { kind: 'api-error', message: API_ERROR_MESSAGE };
  return { kind: 'api-error', message: orDefault(err.message, API_ERROR_MESSAGE) };
}
