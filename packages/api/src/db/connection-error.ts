// DB に接続できないことによる失敗かの判定（T2-2。Sprint 1 までは db/migrate.ts にあった）。
// 起動時のマイグレーションの再試行（migrate-on-startup.ts）と、業務 API の 503 への変換（error-response.ts）の両方が使う。
// 種類を足すと両方の動きが変わる（起動時は再試行し続け、業務 API は 503 になる）ことに注意する（ADR 0004・0005）
import { errorChain } from '../error-chain';

/** 接続できないことを示す code（Node.js のネットワークエラーと SQLSTATE） */
const CONNECTION_ERROR_CODES = new Set([
  'ECONNREFUSED', // DB コンテナが停止している
  'ENOTFOUND', // 名前解決できない
  'EAI_AGAIN', // 名前解決が一時的に失敗した（コンテナ起動直後など）
  '57P03', // cannot_connect_now: DB が起動処理中
  '57P01', // admin_shutdown: DB が停止処理に入り接続が切られた
]);

/**
 * pg が code を付けずに投げるエラーの文言（pg 8.23.1 / pg-pool 3.14.0 で確認）。
 * 部分一致や /timeout/i で緩く調べると、文のタイムアウト（57014）まで再試行して止まらなくなるため完全一致で比べる
 */
const CONNECTION_ERROR_MESSAGES = new Set([
  'timeout exceeded when trying to connect', // pg-pool: プールの取得待ちのタイムアウト
  'Connection terminated due to connection timeout', // pg-pool: クライアントの接続のタイムアウト
  'Connection terminated unexpectedly', // pg: 接続断
]);

function isSingleConnectionError(err: Error): boolean {
  const code = (err as { code?: unknown }).code;
  if (typeof code === 'string' && CONNECTION_ERROR_CODES.has(code)) {
    return true;
  }
  return CONNECTION_ERROR_MESSAGES.has(err.message);
}

/**
 * DB に接続できないことによる失敗なら true（起動を続けて再試行する）。
 * Node.js の接続処理や Drizzle はエラーを包むため、cause と AggregateError の errors もたどる（errorChain。T1-3）
 */
export function isConnectionError(err: unknown): boolean {
  return errorChain(err).some((current) => current instanceof Error && isSingleConnectionError(current));
}
