// ログイン画面の接続状態のカード用の health の確認（errors.md §1）
import { fetchHealth } from './api/health';
import { type ConnectionStatus, statusFromError } from './connection-status';

/**
 * health を呼び、表示する状態に変えて返す（失敗しても reject しない）。
 * ログイン画面に切り替えると決めた時点で呼び始める。画面の描画を待ってから呼ぶと、
 * 描画が遅れた分だけ上限（5秒）の打ち切りも遅れ、「確認中…」が長く残るため
 */
export function startHealthCheck(): Promise<ConnectionStatus> {
  return fetchHealth().then(
    (): ConnectionStatus => ({ kind: 'ok' }),
    // ApiClientError 以外（200 で本文が JSON でない時の SyntaxError など）も受け、「確認中…」で止めない
    (err: unknown): ConnectionStatus => statusFromError(err),
  );
}
