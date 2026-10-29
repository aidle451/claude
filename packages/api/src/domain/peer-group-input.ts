// ピアグループを作る要求の検証（POST /peer-groups。openapi の説明「入力の決まり」、ADR 0009）
// 前後の空白を除いた後の値で確かめ、保存するのも除いた後の値。中の改行は purpose だけ許す
import { ERROR_CODE } from '@scb/shared';
import { z } from 'zod';
import { AppError } from '../errors';
import { ANY_CASE_UUID } from '../uuid';
import { MULTILINE_FORBIDDEN, NAME_FORBIDDEN, VISIBLE, codePoints, hasOnlyAllowedChars } from './text-rules';

export const GROUP_NAME_MAX = 40;
export const GROUP_PURPOSE_MAX = 200;
export const GROUP_INTERFACES_MAX = 10;

function textRule(forbidden: RegExp, max: number) {
  return z
    .string()
    .transform((s) => s.trim())
    .refine((s) => codePoints(s) >= 1 && codePoints(s) <= max && hasOnlyAllowedChars(s, forbidden) && VISIBLE.test(s));
}

const interfaceIdsRule = z
  .array(z.string().regex(ANY_CASE_UUID))
  .min(1)
  .max(GROUP_INTERFACES_MAX)
  .transform((ids) => ids.map((id) => id.toLowerCase()))
  // 小文字にそろえて同じになる id を2回含めない（大文字と小文字の違いだけの2回も断る）
  .refine((ids) => new Set(ids).size === ids.length);

/** 上のプロパティ以外は無視する（zod の object は未知のキーを落とす） */
const createPeerGroupBody = z.object({
  name: textRule(NAME_FORBIDDEN, GROUP_NAME_MAX),
  purpose: textRule(MULTILINE_FORBIDDEN, GROUP_PURPOSE_MAX),
  interfaceIds: interfaceIdsRule,
});

export type CreatePeerGroupInput = z.infer<typeof createPeerGroupBody>;

/** JSON を解析した本文を検証する。失敗は 400 VALIDATION_ERROR。存在しないインターフェースの確かめは DB で行う */
export function parseCreatePeerGroup(body: unknown): CreatePeerGroupInput {
  const result = createPeerGroupBody.safeParse(body);
  if (!result.success) {
    throw new AppError(400, ERROR_CODE.VALIDATION_ERROR);
  }
  return result.data;
}
