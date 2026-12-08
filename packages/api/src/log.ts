// ログ出力の共通処理（ADR 0005・0006）
// 例外のメッセージやスタックには接続 URL などが含まれうるため出さず、日本語の説明とエラーの code だけを出す。
// マイグレーションが止まった時だけは、どの制約で止まったかを db のログを見ずに分かるよう、制約名も出す（ADR 0005 の Sprint 7 追記）
import { errorChain } from './error-chain';

/** code として扱う値の形（SQLSTATE や Node.js のエラーコード） */
const CODE_SHAPE = /^[A-Za-z0-9_]+$/;

/** 出してよい制約名の形（PostgreSQL の識別子の長さの上限 63 文字。引用符・空白・URL などが混ざった値は出さない。ADR 0006） */
const CONSTRAINT_SHAPE = /^[A-Za-z0-9_]{1,63}$/;

/**
 * code を持つ最初の例外。Drizzle などが元の例外を cause に包むため、errorChain で外側から順にたどる
 * （AggregateError の errors は見ない。Sprint 0 の動き）。errorCode と errorConstraint が同じ例外を見るために1か所にする
 */
function codedError(err: unknown): { code: string; constraint?: unknown } | undefined {
  for (const current of errorChain(err, { followAggregate: false })) {
    const found = current as { code?: unknown; constraint?: unknown };
    if (typeof found.code === 'string' && CODE_SHAPE.test(found.code)) {
      return { code: found.code, constraint: found.constraint };
    }
  }
  return undefined;
}

/** 例外から code（SQLSTATE や Node.js のエラーコード）だけを取り出す。無ければ undefined */
export function errorCode(err: unknown): string | undefined {
  return codedError(err)?.code;
}

/**
 * 例外から制約名（pg のエラーの constraint）を取り出す。無ければ undefined。
 * code を見つけたのと同じ例外の constraint だけを使う（外側の包みの constraint と内側の code を組み合わせない。T7-9-06）。
 * 識別子の形でない値は出さない（T7-9-07）
 */
export function errorConstraint(err: unknown): string | undefined {
  return safeConstraint(codedError(err)?.constraint);
}

/** 制約名として出してよい形（文字列で識別子の形）の時だけその値を返す。形の確かめだけを持つ */
function safeConstraint(value: unknown): string | undefined {
  return typeof value === 'string' && CONSTRAINT_SHAPE.test(value) ? value : undefined;
}

/** 日本語の説明と code（あれば）を標準エラーに出す */
export function logError(message: string, err?: unknown): void {
  const code = errorCode(err);
  console.error(code ? `${message}（code: ${code}）` : message);
}

/**
 * マイグレーションが止まった時のログ。logError の形に制約名（あれば）を足す（ADR 0005 の Sprint 7 追記）。
 * 業務 API の 500 などのほかのログは logError のまま変えない
 */
export function logMigrationError(message: string, err: unknown): void {
  // 原因の鎖は1回だけたどり、code と制約名を同じ例外から取る（T7-9-06。2回たどって同じ結果になることに頼らない）
  const found = codedError(err);
  if (!found) {
    console.error(message);
    return;
  }
  const constraint = safeConstraint(found.constraint);
  console.error(
    constraint ? `${message}（code: ${found.code}、制約: ${constraint}）` : `${message}（code: ${found.code}）`,
  );
}

/** 日本語の説明を標準出力に出す */
export function logInfo(message: string): void {
  console.log(message);
}
