// ピアグループを作る要求の検証（POST /peer-groups。openapi の説明「入力の決まり」、ADR 0009）
// 前後の空白を除いた後の値で確かめ、保存するのも除いた後の値。中の改行は purpose だけ許す
import { ERROR_CODE } from '@scb/shared';
import { z } from 'zod';
import { AppError } from '../errors';
import { ANY_CASE_UUID } from '../uuid';

export const GROUP_NAME_MAX = 40;
export const GROUP_PURPOSE_MAX = 200;
export const GROUP_INTERFACES_MAX = 10;

/** 名前に含めない文字: 制御文字（一般分類 Cc。U+0000〜U+001F・U+007F〜U+009F）、行区切り U+2028、段落区切り U+2029 */
const NAME_FORBIDDEN = /[\p{Cc}\u2028\u2029]/u;
/** 目的に含めない文字: 名前と同じだが、改行 \n（U+000A）だけは許す。\r は直さずに断る（画面が \n にそろえて送る） */
const PURPOSE_FORBIDDEN = /(?!\n)[\p{Cc}\u2028\u2029]/u;
/** 対になっていないサロゲート（u フラグでは、対になったものは1つのコードポイントとして扱われ、ここに当たらない） */
const LONE_SURROGATE = /[\uD800-\uDFFF]/u;
/**
 * 見える文字（空白・改行・書式文字 Cf 以外）。JS の \s は trim が除く文字と同じ集合。
 * ゼロ幅空白だけのように、見た目が空の名前・目的を作らないため
 */
const VISIBLE = /[^\s\p{Cf}]/u;

/** コードポイントの数（1コードポイントの絵文字は1文字。UTF-16 の長さではない） */
function codePoints(text: string): number {
  return [...text].length;
}

function textRule(forbidden: RegExp, max: number) {
  return z
    .string()
    .transform((s) => s.trim())
    .refine(
      (s) =>
        codePoints(s) >= 1 && codePoints(s) <= max && !forbidden.test(s) && !LONE_SURROGATE.test(s) && VISIBLE.test(s),
    );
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
  purpose: textRule(PURPOSE_FORBIDDEN, GROUP_PURPOSE_MAX),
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
