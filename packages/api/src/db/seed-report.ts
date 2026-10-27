// seed-cli の出力の文を作る（data-model §4.1）。seed-cli.ts は読み込むと投入を始めるため、テストできるよう別に置く
import type { SeedSummary } from './seed';

/** SeedSummary の9項目を日本語の行にする（「インターフェース」の呼び名で出す。ADR 0008） */
export function seedSummaryLines(summary: SeedSummary): string[] {
  return [
    'ダミーデータを投入しました',
    `  ピア: ${summary.peers}人`,
    `  インターフェース: ${summary.interfaces}個`,
    `  ピアのインターフェース: ${summary.peerInterfaces}件`,
    `  つながり: ${summary.connections}本`,
    `  承認待ちの申請: ${summary.pendingRequests}件`,
    `  ピアグループ: ${summary.peerGroups}個`,
    `  ピアグループのメンバー: ${summary.peerGroupMembers}人`,
    `  ピアグループへの誘い: ${summary.groupInvitations}件`,
    `  お知らせ: ${summary.notifications}件`,
  ];
}
