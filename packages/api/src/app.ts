// API アプリケーションの組み立て。依存（DB・時計・署名鍵など）は外から注入し、テストで差し替えられるようにする（ADR 0007）
import { API_BASE_PATH, ERROR_CODE, apiError } from '@scb/shared';
import { Hono } from 'hono';
import type { Db } from './db/client';
import { toErrorResponse } from './error-response';
import { logError } from './log';
import { createDbAccess } from './repo/guard';
import { connectionRequestRoutes } from './routes/connection-requests';
import { groupInvitationRoutes } from './routes/group-invitations';
import { healthRoute, type CheckDb } from './routes/health';
import { interfaceRoutes } from './routes/interfaces';
import { notificationRoutes } from './routes/notifications';
import { peerGroupRoutes } from './routes/peer-groups';
import { peerRoutes } from './routes/peers';
import { searchRoutes } from './routes/search';
import { sessionRoutes } from './routes/session';

/** health だけを使う依存（Sprint 0 のテストはこれだけで createApp を呼ぶ） */
type HealthDeps = { checkDb: CheckDb };

/** 業務 API の依存（ADR 0007「createApp の依存」） */
export type BusinessDeps = {
  /** 起動時のマイグレーションが終わったか。false の間、業務 API は問い合わせずに 503 */
  isMigrated: () => boolean;
  /** 業務 API が DB を読む入口（ログインの確認のピアの存在確認を含む） */
  db: Db;
  /** Cookie の署名鍵 */
  sessionKey: string;
  /** 現在時刻（UNIX 時刻のミリ秒。Date.now と同じ） */
  now: () => number;
};

export type AppDeps = HealthDeps | (HealthDeps & BusinessDeps);

function hasBusinessDeps(deps: AppDeps): deps is HealthDeps & BusinessDeps {
  return 'db' in deps;
}

export function createApp(deps: AppDeps): Hono {
  const app = new Hono();
  app.route(`${API_BASE_PATH}/health`, healthRoute(deps.checkDb));

  if (hasBusinessDeps(deps)) {
    const { sessionKey, now } = deps;
    const access = createDbAccess(deps.db, deps.isMigrated);
    const authDeps = { access, sessionKey, now };
    app.route(API_BASE_PATH, sessionRoutes(authDeps));
    app.route(API_BASE_PATH, peerRoutes(authDeps));
    app.route(API_BASE_PATH, interfaceRoutes(authDeps));
    app.route(API_BASE_PATH, peerGroupRoutes(authDeps));
    app.route(API_BASE_PATH, groupInvitationRoutes(authDeps));
    app.route(API_BASE_PATH, notificationRoutes(authDeps));
    app.route(API_BASE_PATH, connectionRequestRoutes(authDeps));
    app.route(API_BASE_PATH, searchRoutes(authDeps));
  }

  // Hono の既定は text/plain のため、全パス共通で Error 形式にそろえる（ADR 0005）。未対応メソッドもここで 404
  app.notFound((c) => c.json(apiError(ERROR_CODE.NOT_FOUND), 404));
  app.onError((err, c) => {
    const { status, code, log } = toErrorResponse(err);
    if (log !== undefined) {
      logError(log, err);
    }
    return c.json(apiError(code), status);
  });
  return app;
}
