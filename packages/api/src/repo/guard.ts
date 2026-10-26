// 業務 API の DB の問い合わせ口（ADR 0005 Sprint 1 追記「業務 API の DB 不通」、ADR 0007「createApp の依存」）
import { ERROR_CODE } from '@scb/shared';
import { AppError } from '../errors';
import type { Db } from '../db/client';

/** 問い合わせ口。マイグレーション未完了の間は問い合わせずに 503 にするため、db は必ず use() 経由で取り出す */
export type DbAccess = {
  use: () => Db;
};

export function createDbAccess(db: Db, isMigrated: () => boolean): DbAccess {
  return {
    use: () => {
      // マイグレーション前はテーブルが無く、問い合わせると SQL のエラー（42P01）で 500 になってしまうため先に止める
      if (!isMigrated()) {
        throw new AppError(503, ERROR_CODE.DB_UNAVAILABLE);
      }
      return db;
    },
  };
}
