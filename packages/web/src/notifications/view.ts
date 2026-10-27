// お知らせの1件を表示用の形に変える純関数と、既読にする id を選ぶ純関数（notifications.md §2.2・§3.1・§7）。
// 知らない種類（Sprint 3 で増える）もここで扱い、画面の部品では種類で分岐しない（PG-3-24）
import type { Notification } from '@scb/shared';
import { formatJpDateTime } from '../format/date';

/** 1回の既読の要求に入れる id の上限（openapi POST /notifications/read） */
export const MARK_READ_CHUNK = 100;

export type NoticeView = {
  /** 「未読」「返事待ち」の印 */
  badges: string[];
  kindLabel: string;
  time: string;
  text: string;
  /** 「メンバー 3人」。知らない種類では出さない */
  sub: string | null;
  /** 「参加する」「辞退する」を出すか（返事待ちの誘いだけ） */
  actions: boolean;
  /** 返事をした後の状態の文 */
  status: string | null;
  /** 「「◯◯」を見る」の文言。グループの無いお知らせでは null */
  groupButton: string | null;
};

const UNKNOWN_TEXT = 'この種類のお知らせは、今の画面では表示できません。';

/**
 * 既読にするかを決めるのに使う部分。Sprint 3 で種類が増えても読めるよう、種類と状態は文字列で受ける
 * （知らない種類では invitation が無いこともある）
 */
export type NoticeLike = { id: string; kind: string; read: boolean; invitation?: { status: string } | null };

/** 返事待ちの誘いか（自動で既読にしない・返事の操作を出す） */
export function isPendingInvitation(n: Pick<NoticeLike, 'kind' | 'invitation'>): boolean {
  return n.kind === 'group_invitation' && n.invitation?.status === 'pending';
}

/** 返事をした誘いの状態の文（グループ名を入れ、フォーカスが移った時にこの文だけで結果が分かるようにする） */
export function invitationStatusText(status: string, groupName: string): string | null {
  if (status === 'accepted') return `「${groupName}」に参加しました`;
  if (status === 'declined') return `「${groupName}」への誘いを辞退しました`;
  return null;
}

/**
 * 表示用の形。引数は API の形だが、知らない種類では group・actor が無いこともあるので、
 * 知っている種類の時だけそれらを読む
 */
export function noticeView(n: Notification, now: Date): NoticeView {
  const pending = isPendingInvitation(n);
  const badges: string[] = [];
  if (!n.read) badges.push('未読');
  if (pending) badges.push('返事待ち');
  const time = formatJpDateTime(n.createdAt, now);
  const kind: string = n.kind;
  if (kind === 'group_created') {
    return {
      badges,
      kindLabel: '新しいピアグループ',
      time,
      text: `${n.actor.name}さんが、ピアグループ「${n.group.name}」を作りました。`,
      sub: `メンバー ${n.group.memberCount}人`,
      actions: false,
      status: null,
      groupButton: `「${n.group.name}」を見る`,
    };
  }
  if (kind === 'group_invitation') {
    return {
      badges,
      kindLabel: '誘い',
      time,
      text: `${n.actor.name}さんが、あなたをピアグループ「${n.group.name}」に誘っています。`,
      sub: `メンバー ${n.group.memberCount}人`,
      actions: pending,
      status: n.invitation ? invitationStatusText(n.invitation.status, n.group.name) : null,
      groupButton: `「${n.group.name}」を見る`,
    };
  }
  return {
    badges,
    kindLabel: 'お知らせ',
    time,
    text: UNKNOWN_TEXT,
    sub: null,
    actions: false,
    status: null,
    groupButton: null,
  };
}

/** 既読にする id（未読のうち返事待ちの誘い以外。応答の順のまま）を100件ずつに分ける。0件なら [] */
export function idsToMarkRead(list: readonly NoticeLike[]): string[][] {
  const ids = list.filter((n) => !n.read && !isPendingInvitation(n)).map((n) => n.id);
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += MARK_READ_CHUNK) chunks.push(ids.slice(i, i + MARK_READ_CHUNK));
  return chunks;
}
