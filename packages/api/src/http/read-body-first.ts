// 本文の読み込みをログインの確認より前に行うミドルウェア（ADR 0005「本文の大きさの上限」の Sprint 3 向けの申し送りを Sprint 2 で適用）
// ルートの定義で、ログインの確認より前に付ける。こうすると上限超え（413）と読む途中の失敗（400）が、
// 未ログイン（401）・DB の停止（503）・マイグレーション未完了（503）より先に決まる
import type { MiddlewareHandler } from 'hono';
import { readBodyText } from './read-body';

/** 読んだ本文（文字列）を後の処理に渡す */
export type BodyEnv = { Variables: { rawBody: string } };

export function readBodyFirst(maxBytes: number): MiddlewareHandler<BodyEnv> {
  return async (c, next) => {
    c.set('rawBody', await readBodyText(c.req.raw, maxBytes));
    await next();
  };
}
