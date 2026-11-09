// 探すキーワードの比べ方（docs/design/network.md §12.2）。ピアとピアグループで同じ関数を使い、違うのは見る項目だけ

/** NFKC で正規化し、英字を小文字にそろえる（ピアグループの名前の比べ方とそろえる） */
export function normalizeForSearch(text: string): string {
  return text.normalize('NFKC').toLowerCase();
}

/** 前後の空白を除いたキーワードを正規化し、半角空白の続きで区切った語（空の語は捨てる。全角空白は正規化で半角になる） */
export function searchWords(trimmed: string): string[] {
  return normalizeForSearch(trimmed)
    .split(/ +/)
    .filter((word) => word !== '');
}

/**
 * 語のすべてが、それぞれ正規化した項目のどれか1つに部分文字列として含まれるか。
 * 項目はつながない（つなぐと、項目の境目をまたいだ語が当たるため）。語が無ければ条件なしで true
 */
export function matchesAllWords(words: readonly string[], normalizedFields: readonly string[]): boolean {
  return words.every((word) => normalizedFields.some((field) => field.includes(word)));
}

/** 文字列を Unicode のコードポイント順で比べる（`<` は UTF-16 の単位で比べ、サロゲートの並びが DB の COLLATE "C" と食い違うため） */
export function compareCodePoints(x: string, y: string): number {
  const xs = [...x];
  const ys = [...y];
  const n = Math.min(xs.length, ys.length);
  for (let i = 0; i < n; i += 1) {
    const diff = xs[i]!.codePointAt(0)! - ys[i]!.codePointAt(0)!;
    if (diff !== 0) {
      return diff;
    }
  }
  return xs.length - ys.length;
}
