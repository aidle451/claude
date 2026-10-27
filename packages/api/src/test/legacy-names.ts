// 改名前の名前（ADR 0008。Sprint 1 までの呼び名）。「旧名が残っていない」ことを確かめるテストだけが使う。
// 受入条件 PG-1-06 の git grep で当たるテストの行を、このファイルに集める（確認の記録で除外の一覧に載せる）
export const LEGACY = {
  /** API の応答の項目名（PeerDetail・NetworkNode） */
  field: 'tags',
  /** テーブル名 */
  table: 'tags',
  /** ピアとの結び付きのテーブル名 */
  joinTable: 'peer_tags',
  /** 結び付きのテーブルの列名 */
  joinColumn: 'tag_id',
  /** SeedSummary の項目名 */
  summaryKeys: ['tags', 'peerTags'],
  /** 画面・出力の日本語の呼び名 */
  word: 'タグ',
} as const;
