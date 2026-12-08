// 互いに依存しない読み出しを並べて出し、全部が終わってから結果を返す（相手を探すの出し方。network.md §12.5・T7-8）

/**
 * 1回の要求が同時に使う接続の数の上限。pg のプールの既定は 10 本で、1回の探すが全部を使うと、ほかの要求が空きを待つ間に
 * 接続の打ち切り（db/client.ts の約2秒）で 503 になりやすくなる。問い合わせは数 ms で終わるので、4 本でも順に待つより十分速く、
 * 残りの 6 本をほかの要求に残せる（T7-8-08 で上限を選んでよいとされた値）
 */
export const PARALLEL_QUERY_LIMIT = 4;

/**
 * tasks を先頭から順に、同時に limit 個まで走らせ、結果を同じ並びで返す。
 * - 1つでも失敗したら、まだ出していないものは出さない（どうせ全体が失敗になるため）
 * - 失敗した時も、出したものがすべて終わってから投げる（応答の後にプールの接続で問い合わせが走り続けないように。T7-8-07）
 * - 失敗が複数ある時は、出した順で最初の失敗を投げる（終わる順で応答を変えない。T7-8-07）。
 *   出すのは先頭から順なので、出していないものはどれも、出したものより後ろにある
 * どの task の失敗も、ここで受け止めてから投げ直すので、扱われない Promise の失敗にならない（T7-8-06）
 */
export async function settleInOrder<T extends readonly unknown[]>(
  tasks: { readonly [K in keyof T]: () => Promise<T[K]> },
  limit: number = PARALLEL_QUERY_LIMIT,
): Promise<T> {
  const list = tasks as readonly (() => Promise<unknown>)[];
  const results: unknown[] = new Array(list.length);
  const failures: { index: number; error: unknown }[] = [];
  let next = 0;

  // 各走り手は、失敗が出るまで、次の未着手の task を取って待つことを繰り返す（走り手自身は失敗しない）
  const runner = async (): Promise<void> => {
    while (failures.length === 0 && next < list.length) {
      const index = next;
      next += 1;
      try {
        results[index] = await list[index]!();
      } catch (error) {
        failures.push({ index, error });
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(Math.max(limit, 1), list.length) }, runner));

  if (failures.length > 0) {
    const first = failures.reduce((a, b) => (b.index < a.index ? b : a));
    throw first.error;
  }
  return results as unknown as T;
}
