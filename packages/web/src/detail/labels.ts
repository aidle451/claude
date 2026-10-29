// 詳細ペインの文言を決める純関数（detail-pane.md §3・§4・§8）
import type { InterfaceCategory } from '@scb/shared';

/** 何次か（自分が基準）。hop 0（自分）は使わない（「これはあなたです。」を出すため） */
export function hopLabel(hop: number | null): { main: string; sub: string } {
  switch (hop) {
    case 1:
      return { main: 'あなたから1次', sub: '直接のつながりです' };
    case 2:
      return { main: 'あなたから2次', sub: '知り合いの知り合いです' };
    case 3:
      return { main: 'あなたから3次', sub: '知り合いの知り合いの、その先の人です' };
    default:
      return { main: 'あなたから3次より遠い', sub: '3次までのつながりでは届かない人です' };
  }
}

/** 似ている度の百分率（整数。「%」は半角） */
export function similarityPercent(similarity: number): string {
  return `${Math.round(Math.min(Math.max(similarity, 0), 1) * 100)}%`;
}

/** 空白だけの値も未登録とみなす */
export function isUnset(value: string): boolean {
  return value.trim() === '';
}

/** インターフェースの種別（思い・技術・活動）。この順で並べる（detail-pane.md §3.3） */
export const INTERFACE_CATEGORIES: readonly { category: InterfaceCategory; label: string }[] = [
  { category: 'thought', label: '思い' },
  { category: 'skill', label: '技術' },
  { category: 'activity', label: '活動' },
];

/**
 * 「つながりを見る」のボタン（§4）。詳細の人が今の中心なら出さない（null）。
 * 自分の詳細で中心が自分以外なら、自分に戻す操作として「自分のつながりを見る」を出す
 */
export function networkButtonLabel(detailId: string, centerId: string, selfId: string): string | null {
  if (detailId === centerId) return null;
  return detailId === selfId ? '自分のつながりを見る' : 'この人のつながりを見る';
}

/**
 * 多さ（degree）の書き方（detail-pane.md §9.4）。Sprint 3 から多さにピアグループとの接続も数えるので「人」を付けない。
 * 詳細のプロフィールと図の一覧の行で同じ数を出す
 */
export function degreeLabel(degree: number): string {
  return String(degree);
}

/** 詳細のプロフィールの「つながりの多さ」の補足 */
export const DEGREE_NOTE = '人とのつながりと、ピアグループとの接続を合わせた数です';
