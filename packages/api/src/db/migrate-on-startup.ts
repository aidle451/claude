// 起動時のマイグレーション適用（ADR 0004）
// DB に接続できない間は HTTP の待ち受けを続けたまま再試行し、それ以外の失敗は起動を中止する
import { errorCode, logError, logInfo, logMigrationError } from '../log';
import { isConnectionError } from './connection-error';

/** 接続できない間の再試行の間隔 */
export const MIGRATION_RETRY_MS = 3000;

/** 28P01 = 認証失敗（SQLSTATE）。設定の誤りなので再試行しない */
const AUTH_FAILED = '28P01';

export function startMigrations(deps: {
  run: () => Promise<void>;
  onMigrated: () => void;
  exit: (code: number) => void;
  retryMs?: number;
}): void {
  const retryMs = deps.retryMs ?? MIGRATION_RETRY_MS;
  const attempt = async (): Promise<void> => {
    try {
      await deps.run();
      deps.onMigrated();
      logInfo('マイグレーションを適用しました（適用済みのものは飛ばしました）');
    } catch (err) {
      if (isConnectionError(err)) {
        logError(`データベースに接続できないため、${retryMs / 1000}秒後にマイグレーションを再試行します`, err);
        setTimeout(() => void attempt(), retryMs);
        return;
      }
      // ログには日本語の説明と code だけを出し、接続 URL などを含みうる例外の中身は出さない（ADR 0006）
      const message =
        errorCode(err) === AUTH_FAILED
          ? 'データベースの認証に失敗したため起動を中止します'
          : 'マイグレーションに失敗したため起動を中止します';
      logMigrationError(message, err);
      deps.exit(1);
    }
  };
  void attempt();
}
