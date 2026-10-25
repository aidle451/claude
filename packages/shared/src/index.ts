// API・Web で共有する型。openapi.d.ts は spec/openapi.yaml から生成したもので、手で編集しない（ADR 0001）
import type { components } from './openapi';

export type { components, operations, paths } from './openapi';

/** GET /health の正常時の応答 */
export type HealthResponse = components['schemas']['Health'];
/** エラー応答の共通形式 { code, message } */
export type ApiError = components['schemas']['Error'];
