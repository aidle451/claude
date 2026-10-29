// 例外の cause をたどる共通の処理（T1-3）
// Drizzle や Node.js の接続処理は元の例外を cause や AggregateError の errors に包むため、
// code の取り出し（log.ts）と接続エラーの判定（db/migrate.ts）の両方がここを通ってたどる

export type ErrorChainOptions = {
  /**
   * AggregateError の errors もたどるか（既定 true）。
   * errorCode は Sprint 0 から cause だけをたどる動きのため false で呼ぶ（T1-3-01: 共通化で動作を変えない）
   */
  followAggregate?: boolean;
};

/**
 * 例外と、その cause（と AggregateError の errors）を、最初の例外から順に1回ずつ並べて返す。
 * オブジェクトでない値（文字列・null・undefined）は入れない。循環した参照でも、一度見たものは飛ばすので必ず終わる
 */
export function errorChain(err: unknown, options: ErrorChainOptions = {}): object[] {
  const followAggregate = options.followAggregate ?? true;
  const seen = new Set<object>();
  const chain: object[] = [];
  // 幅優先にする（cause の連鎖では外側から内側の順になり、Sprint 0 の errorCode と同じ順で code を見つけられる）
  const queue: unknown[] = [err];
  while (queue.length > 0) {
    const current = queue.shift();
    if (typeof current !== 'object' || current === null || seen.has(current)) {
      continue;
    }
    seen.add(current);
    chain.push(current);
    const cause = (current as { cause?: unknown }).cause;
    if (cause !== undefined) {
      queue.push(cause);
    }
    if (followAggregate && current instanceof AggregateError && Array.isArray(current.errors)) {
      queue.push(...(current.errors as unknown[]));
    }
  }
  return chain;
}

/**
 * 一意の制約 constraint の違反（SQLSTATE 23505）か。ロックをすり抜けた同時の書き込みの最後の守りを 409 に変える時に使う。
 * 制約の名前で見分け、別の制約の違反を取り違えて 409 にしない
 */
export function isUniqueViolation(err: unknown, constraint: string): boolean {
  return errorChain(err).some((e) => {
    const found = e as { code?: unknown; constraint?: unknown };
    return found.code === '23505' && found.constraint === constraint;
  });
}
