// 利用者が書く文章（ピアグループの名前・目的、申請のメッセージ）の文字の決まり（openapi の `POST /peer-groups` の説明）
// 名前・目的・メッセージで同じ決まりを使うため1か所にまとめる（片方だけ直して食い違わないように）

/** 名前に含めない文字: 制御文字（一般分類 Cc。U+0000〜U+001F・U+007F〜U+009F）、行区切り U+2028、段落区切り U+2029 */
export const NAME_FORBIDDEN = /[\p{Cc}\u2028\u2029]/u;
/** 目的・メッセージに含めない文字: 名前と同じだが、改行 \n（U+000A）だけは許す。\r は直さずに断る（画面が \n にそろえて送る） */
export const MULTILINE_FORBIDDEN = /(?!\n)[\p{Cc}\u2028\u2029]/u;
/** 対になっていないサロゲート（u フラグでは、対になったものは1つのコードポイントとして扱われ、ここに当たらない） */
export const LONE_SURROGATE = /[\uD800-\uDFFF]/u;
/**
 * 見える文字（空白・改行・書式文字 Cf 以外）。JS の \s は trim が除く文字と同じ集合。
 * ゼロ幅空白だけのように、見た目が空の文章を作らないため
 */
export const VISIBLE = /[^\s\p{Cf}]/u;

/** コードポイントの数（1コードポイントの絵文字は1文字。UTF-16 の長さではない） */
export function codePoints(text: string): number {
  return [...text].length;
}

/** 前後の空白を除いた後の文章が、使える文字だけでできているか（長さと空かどうかは呼ぶ側で確かめる） */
export function hasOnlyAllowedChars(text: string, forbidden: RegExp): boolean {
  return !forbidden.test(text) && !LONE_SURROGATE.test(text);
}
