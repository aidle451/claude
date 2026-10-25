// ヘルスチェック（ADR 0005）
import type { ApiError, HealthResponse } from '@scb/shared';
import { Hono } from 'hono';

/** DB に問い合わせできるか。false も例外も「できない」とみなす */
export type CheckDb = () => Promise<boolean>;

// 応答の形は spec/openapi.yaml から生成した型で縛る（仕様と実装のずれを型チェックで検知するため）
const HEALTH_OK: HealthResponse = { status: 'ok', db: 'ok' };
const DB_UNAVAILABLE: ApiError = { code: 'DB_UNAVAILABLE', message: 'データベースに接続できません' };

/**
 * ping の上限（ミリ秒）。DB が停止ではなく無応答（一時停止・スリープ復帰直後など）の時、
 * プールに残った接続での問い合わせには connectionTimeoutMillis が効かず待ち続けるため、health の ping だけを打ち切る（ADR 0005）
 */
export const PING_TIMEOUT_MS = 2000;

/** 上限を超えたことを表す。ping の失敗と同じく false に読み替えるため、外には出さない */
class PingTimeoutError extends Error {}

/**
 * ping を上限付きで待つ。上限は setTimeout で作る（プール全体の query_timeout だとマイグレーションやシードの長い処理まで切れるため）。
 * 先に決着したら必ずタイマーを消し、要求ごとにタイマーが残らないようにする
 */
async function withTimeout(promise: Promise<void>, timeoutMs: number): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new PingTimeoutError()), timeoutMs);
  });
  try {
    await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * checkDb を組み立てる。マイグレーション未完了の間は ping を呼ばずに false（ADR 0004）。
 * ping が失敗するか上限（既定 PING_TIMEOUT_MS）までに終わらなければ false。
 * 結果はキャッシュせず、呼ぶたびに評価し直す（DB 復帰後に再起動なしで 200 に戻すため）
 */
export function makeCheckDb(deps: {
  isMigrated: () => boolean;
  ping: () => Promise<void>;
  pingTimeoutMs?: number;
}): CheckDb {
  const pingTimeoutMs = deps.pingTimeoutMs ?? PING_TIMEOUT_MS;
  return async () => {
    if (!deps.isMigrated()) {
      return false;
    }
    try {
      await withTimeout(deps.ping(), pingTimeoutMs);
      return true;
    } catch {
      // DB 停止・無応答中は healthcheck のたびに失敗するため、ログは出さず 503 で伝える
      return false;
    }
  };
}

export function healthRoute(checkDb: CheckDb): Hono {
  const route = new Hono();
  route.get('/', async (c) => {
    let ok: boolean;
    try {
      ok = await checkDb();
    } catch {
      // 例外も DB 不通として扱う。例外の中身は接続 URL を含みうるため応答にもログにも出さない
      ok = false;
    }
    if (!ok) {
      return c.json(DB_UNAVAILABLE, 503);
    }
    return c.json(HEALTH_OK, 200);
  });
  return route;
}
