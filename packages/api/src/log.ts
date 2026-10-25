// ログ出力の共通処理（ADR 0005・0006）
// 例外のメッセージやスタックには接続 URL などが含まれうるため出さず、日本語の説明とエラーの code だけを出す

/**
 * 例外から code（SQLSTATE や Node.js のエラーコード）だけを取り出す。無ければ undefined。
 * Drizzle などが元の例外を cause に包むため、cause もたどる（循環で止まらないよう一度見たものは飛ばす）
 */
export function errorCode(err: unknown): string | undefined {
  const seen = new Set<unknown>();
  let current: unknown = err;
  while (typeof current === 'object' && current !== null && !seen.has(current)) {
    seen.add(current);
    const code = (current as { code?: unknown }).code;
    if (typeof code === 'string' && /^[A-Za-z0-9_]+$/.test(code)) {
      return code;
    }
    current = (current as { cause?: unknown }).cause;
  }
  return undefined;
}

/** 日本語の説明と code（あれば）を標準エラーに出す */
export function logError(message: string, err?: unknown): void {
  const code = errorCode(err);
  console.error(code ? `${message}（code: ${code}）` : message);
}

/** 日本語の説明を標準出力に出す */
export function logInfo(message: string): void {
  console.log(message);
}
