// API アプリケーションの組み立て。依存（DB の確認など）は外から注入し、テストで差し替えられるようにする
import type { ApiError } from '@scb/shared';
import { Hono } from 'hono';
import { logError } from './log';
import { healthRoute, type CheckDb } from './routes/health';

export type AppDeps = { checkDb: CheckDb };

export const API_BASE_PATH = '/api/v1';

const NOT_FOUND: ApiError = { code: 'NOT_FOUND', message: '指定されたAPIは存在しません' };
const INTERNAL_ERROR: ApiError = { code: 'INTERNAL_ERROR', message: 'サーバーでエラーが発生しました' };

export function createApp(deps: AppDeps): Hono {
  const app = new Hono();
  app.route(`${API_BASE_PATH}/health`, healthRoute(deps.checkDb));

  // Hono の既定は text/plain のため、全パス共通で Error 形式にそろえる（ADR 0005）
  app.notFound((c) => c.json(NOT_FOUND, 404));
  app.onError((err, c) => {
    logError('捕捉されない例外が発生しました', err);
    return c.json(INTERNAL_ERROR, 500);
  });
  return app;
}
