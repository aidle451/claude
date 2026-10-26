// API・Web で共有する型と定数。openapi.d.ts は spec/openapi.yaml から生成したもので、手で編集しない（ADR 0001）
import type { components } from './openapi';

export type { components, operations, paths } from './openapi';

type Schemas = components['schemas'];

/** GET /health の正常時の応答 */
export type HealthResponse = Schemas['Health'];
/** エラー応答の共通形式 { code, message } */
export type ApiError = Schemas['Error'];
/** 機械判定用のエラーコード（openapi の ErrorCode の enum） */
export type ErrorCode = Schemas['ErrorCode'];
/** ピアの要約（一覧・共通の知人） */
export type PeerSummary = Schemas['PeerSummary'];
/** GET /peers の応答 */
export type PeerList = Schemas['PeerList'];
/** POST /session の本文 */
export type CreateSessionRequest = Schemas['CreateSessionRequest'];
/** GET /me・POST /session の応答 */
export type Me = Schemas['Me'];
/** タグ */
export type Tag = Schemas['Tag'];
/** タグの種別 */
export type TagCategory = Schemas['TagCategory'];
/** 自分との関係 */
export type RelationToMe = Schemas['RelationToMe'];
/** GET /peers/{id} の応答 */
export type PeerDetail = Schemas['PeerDetail'];
/** グラフのノード */
export type NetworkNode = Schemas['NetworkNode'];
/** グラフの線 */
export type NetworkEdge = Schemas['NetworkEdge'];
/** GET /peers/{id}/network の応答 */
export type Network = Schemas['Network'];

/** API のベースパス（openapi の servers[0].url。T1-2） */
export const API_BASE_PATH = '/api/v1';

/**
 * 全エラーコードの一覧（実行時に使う。T1-2）。
 * 型の enum は生成物にしか無く実行時に参照できないため、ここで値を並べ、下の型の検査で enum と過不足が無いことを保証する
 */
export const ERROR_CODES = [
  'VALIDATION_ERROR',
  'UNAUTHENTICATED',
  'NOT_FOUND',
  'PEER_NOT_FOUND',
  'REQUEST_REJECTED',
  'INTERNAL_ERROR',
  'DB_UNAVAILABLE',
] as const satisfies readonly ErrorCode[];

// enum に値が足されたのに ERROR_CODES に足し忘れた場合、ここが型エラーになる
type MissingCodes = Exclude<ErrorCode, (typeof ERROR_CODES)[number]>;
const _noMissingCodes: [MissingCodes] extends [never] ? true : MissingCodes = true;
void _noMissingCodes;

/**
 * コード名で引ける定数（例 ERROR_CODE.PEER_NOT_FOUND）。api・web の実装でコードの文字列を直接書かずに済ませるため（T1-2-03）
 */
export const ERROR_CODE = Object.freeze(Object.fromEntries(ERROR_CODES.map((code) => [code, code]))) as {
  readonly [K in ErrorCode]: K;
};

/** エラーコードごとの固定の文言（openapi の ErrorCode の説明のとおり） */
export const ERROR_MESSAGES: Readonly<Record<ErrorCode, string>> = {
  VALIDATION_ERROR: '入力が正しくありません',
  UNAUTHENTICATED: 'ログインしてください',
  NOT_FOUND: '指定されたAPIは存在しません',
  PEER_NOT_FOUND: '指定された人が見つかりません',
  REQUEST_REJECTED: 'リクエストを受け付けられません',
  INTERNAL_ERROR: 'サーバーでエラーが発生しました',
  DB_UNAVAILABLE: 'データベースに接続できません',
};

/** コードから { code, message } の本文を作る */
export function apiError(code: ErrorCode): ApiError {
  return { code, message: ERROR_MESSAGES[code] };
}
