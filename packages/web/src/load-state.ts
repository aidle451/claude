// 読み込み・エラーの状態（一覧・グラフ・詳細で同じ形にし、描画を共通にする。errors.md §6）
import { ERROR_CODE } from '@scb/shared';
import { ApiClientError } from './api/client';
import { statusFromError } from './connection-status';

export type ErrorLoad = {
  kind: 'error';
  state: 'db-error' | 'api-error';
  message: string;
  /** 応答のコード。404 の補足とボタンの出し分けに使う（ApiClientError 以外は null） */
  code: string | null;
};

export type LoadState<T> = { kind: 'loading' } | { kind: 'ok'; data: T } | ErrorLoad;

export const LOADING = { kind: 'loading' } as const;

export function toErrorLoad(err: unknown): ErrorLoad {
  const s = statusFromError(err);
  return { kind: 'error', state: s.kind, message: s.message, code: err instanceof ApiClientError ? err.code : null };
}

export function isPeerNotFound(load: LoadState<unknown>): boolean {
  return load.kind === 'error' && load.code === ERROR_CODE.PEER_NOT_FOUND;
}

export function isGroupNotFound(load: LoadState<unknown>): boolean {
  return load.kind === 'error' && load.code === ERROR_CODE.PEER_GROUP_NOT_FOUND;
}

/** 再試行のボタンを押すよう促す補足（errors.md §2.1） */
export const RETRY_HINT = 'しばらくしてから、「もう一度読み込む」を押してください';
export const RETRY_LABEL = 'もう一度読み込む';
