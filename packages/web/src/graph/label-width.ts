// 名前の幅の見積もり（docs/design/ui/graph-style.md §4.6.2 の3・§13.3）。
// グループの置き場所（group-layout）と名前の間引き（label-place）の両方が使うので、互いを読み込まないよう1つに分けた
import { GRAPH_TOKENS } from './tokens';

/**
 * 名前の幅の見積もり。U+0000〜U+00FF と半角カナは 7、それ以外は 12（12px の全角）。
 * 96px を超えると後ろが省かれるので 96 で頭打ちにし、文字背景の内側の余白 2 を両側に足す
 */
export function labelWidth(text: string): number {
  let sum = 0;
  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0;
    sum += cp <= 0xff || (cp >= 0xff61 && cp <= 0xff9f) ? 7 : 12;
  }
  return Math.min(GRAPH_TOKENS.labelMaxWidth, sum) + GRAPH_TOKENS.labelPad * 2;
}
