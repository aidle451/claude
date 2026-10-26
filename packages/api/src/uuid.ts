// uuid の形の正規表現（入力の検証・Cookie の検証・SQL の配列の部品で共通に使う）
// 1か所にまとめるのは、片方だけ直して「入力では受け付ける id が Cookie では受け付けられない」ずれを作らないため（コードレビュー C1）

const UUID_PATTERN = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

/** 正規形（小文字）の uuid。発行する id・DB から読んだ id はこの形 */
export const LOWER_UUID = new RegExp(`^${UUID_PATTERN}$`);

/** 入力で受け付ける uuid（openapi の PeerIdInput。大文字・小文字を問わない） */
export const ANY_CASE_UUID = new RegExp(`^${UUID_PATTERN}$`, 'i');
