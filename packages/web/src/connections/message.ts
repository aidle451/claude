// 申請のメッセージの数え方と送る値（connections.md §2.2）。ピアグループの目的と同じ数え方
// （改行を \n にそろえ、前後の空白を除き、コードポイントで数える。peer-group.md §2.4）
import { countChars, normalizePurpose } from '../peer-group/form';

export const MESSAGE_MAX = 200;

/** 送る値（改行をそろえ、前後の空白を除く） */
export function normalizeMessage(draft: string): string {
  return normalizePurpose(draft);
}

export function messageLength(draft: string): number {
  return countChars(normalizeMessage(draft));
}

/** 文字数の表示（200 を超えると理由を添える） */
export function messageCountText(draft: string): string {
  const n = messageLength(draft);
  return n > MESSAGE_MAX
    ? `${n} / ${MESSAGE_MAX}文字（${MESSAGE_MAX}文字を超えています）`
    : `${n} / ${MESSAGE_MAX}文字`;
}

/** 送る前の確かめ。空でも送れる（S3-1-22）。201文字以上はエラー */
export function messageError(draft: string): string | null {
  const n = messageLength(draft);
  return n > MESSAGE_MAX ? `メッセージは${MESSAGE_MAX}文字までです（今 ${n}文字）` : null;
}
