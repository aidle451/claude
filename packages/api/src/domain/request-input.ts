// つながりの申請の要求の検証（POST /connection-requests・POST /group-connection-requests。openapi の `RequestMessage`、ADR 0010）
// 失敗は 400 VALIDATION_ERROR。存在・権限・状態の確かめは DB で行う
import { ERROR_CODE } from '@scb/shared';
import { z } from 'zod';
import { AppError } from '../errors';
import { ANY_CASE_UUID } from '../uuid';
import { MULTILINE_FORBIDDEN, VISIBLE, codePoints, hasOnlyAllowedChars } from './text-rules';

export const REQUEST_MESSAGE_MAX = 200;

const uuidInput = z
  .string()
  .regex(ANY_CASE_UUID)
  .transform((id) => id.toLowerCase());

/**
 * メッセージ。前後の空白を除いた後で 0〜200 文字。使える文字はピアグループの目的と同じ（改行 \n だけは含んでよい）。
 * 空を許す点だけが目的と違う。空でなければ見える文字を1つ以上含む（ゼロ幅空白だけは断る）。省くと空文字
 */
const messageRule = z
  .string()
  .transform((s) => s.trim())
  .refine(
    (s) =>
      codePoints(s) <= REQUEST_MESSAGE_MAX &&
      hasOnlyAllowedChars(s, MULTILINE_FORBIDDEN) &&
      (s === '' || VISIBLE.test(s)),
  )
  .optional()
  .transform((s) => s ?? '');

/** 上のプロパティ以外は無視する（zod の object は未知のキーを落とす） */
const createConnectionRequestBody = z.object({ toPeerId: uuidInput, message: messageRule });

const createGroupConnectionRequestBody = z
  .object({
    fromGroupId: uuidInput.optional(),
    toPeerId: uuidInput.optional(),
    toGroupId: uuidInput.optional(),
    message: messageRule,
  })
  // 相手はちょうど一方。申請する側がピア（fromGroupId なし）ならピアどうしになるので toGroupId が要る
  .refine((b) => (b.toPeerId === undefined) !== (b.toGroupId === undefined))
  .refine((b) => b.fromGroupId !== undefined || b.toGroupId !== undefined);

export type CreateConnectionRequestInput = z.infer<typeof createConnectionRequestBody>;

/** 接続の端（申請する側・相手）。ピアかピアグループのどちらか */
export type EndInput = { kind: 'peer'; id: string } | { kind: 'group'; id: string };

/** 接続の申請の入力。申請する側が自分（ピア）の時は from が undefined */
export type CreateGroupConnectionRequestInput = {
  fromGroupId: string | undefined;
  to: EndInput;
  message: string;
};

function parseWith<T>(schema: z.ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new AppError(400, ERROR_CODE.VALIDATION_ERROR);
  }
  return result.data;
}

export function parseCreateConnectionRequest(body: unknown): CreateConnectionRequestInput {
  return parseWith(createConnectionRequestBody, body);
}

export function parseCreateGroupConnectionRequest(body: unknown): CreateGroupConnectionRequestInput {
  const b = parseWith(createGroupConnectionRequestBody, body);
  const to: EndInput =
    b.toPeerId !== undefined ? { kind: 'peer', id: b.toPeerId } : { kind: 'group', id: b.toGroupId! };
  return { fromGroupId: b.fromGroupId, to, message: b.message };
}
