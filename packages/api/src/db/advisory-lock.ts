// PostgreSQL のアドバイザリロック（セッション単位）の番号と取得・解放（コードレビュー R3）
import type pg from 'pg';

/**
 * ロックの番号。アドバイザリロックは DB ごとに独立しているため、同じ DB の中で用途ごとに別の番号にする。
 * 値そのものに意味は無く、ほかの用途と重ならなければよい
 */
export const LOCK_KEYS = {
  /** マイグレーションの適用（起動時・db:migrate・テストの前処理の同時実行を直列にする） */
  migration: 5_301_001,
  /** テストの実行全体（別々の npm test がテスト用 DB を消し合わないよう直列にする） */
  testRun: 5_301_002,
} as const;

/**
 * 接続 client でロックを取る。ほかのセッションが持っていれば解放されるまで待つ。
 * 待つ時は onWait を一度だけ呼ぶ（止まっているのではなく待っていることを利用者に知らせるため）
 */
export async function acquireLock(client: pg.PoolClient, key: number, onWait?: () => void): Promise<void> {
  const tried = await client.query<{ locked: boolean }>('select pg_try_advisory_lock($1) as locked', [key]);
  if (tried.rows[0]?.locked === true) {
    return;
  }
  onWait?.();
  await client.query('select pg_advisory_lock($1)', [key]);
}

/** 接続 client が持つロックを解放する */
export async function releaseLock(client: pg.PoolClient, key: number): Promise<void> {
  await client.query('select pg_advisory_unlock($1)', [key]);
}
