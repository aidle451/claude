// ホップ数（深さ）の決まり（network.md §2、CLAUDE.md のドメインルール「深さ」）

/**
 * ホップ数を数える上限（3 次まで）。詳細（何次か）と探す（並びのホップ数）の両方がここから読む（T7-8-02）。
 * depth の入力の 1〜3（validation.ts）は openapi の入力の決まりなので別に持つ
 */
export const MAX_HOP = 3;
