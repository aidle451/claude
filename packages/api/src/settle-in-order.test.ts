// settleInOrder（互いに依存しない読み出しを並べて出す道具）の単体テスト（Sprint 7 サイクル2。T7-8-04・T7-8-06・T7-8-07・T7-8-08）。
// サイクル1 の総合レビューの「サイクル2 で直すべき点」6: 同時に出す数の上限 4 を守っていることを確かめる。
// 確かめること: 同時に走るのは最大 4、5つ目以降は空きが出てから出す、結果は入力の順、途中の失敗の扱い
// 各 task の終わりはテストが決める（下の gate）。時間の待ちを使わないので、終わる順を思いどおりに決められる
import { describe, expect, it } from 'vitest';
import { PARALLEL_QUERY_LIMIT, settleInOrder } from './settle-in-order';

/** 終わらせ方をテストが決める task（出されたか・今走っているか・結果を見られる） */
type Gate<T> = {
  /** settleInOrder に渡す task */
  task: () => Promise<T>;
  /** 出された（task が呼ばれた）か */
  started: () => boolean;
  /** 成功で終わらせる */
  succeed: (value: T) => void;
  /** 失敗で終わらせる */
  fail: (error: unknown) => void;
};

/** gate を n 個作り、今走っている数と、その最大を数える */
function gates<T>(n: number) {
  let running = 0;
  let maxRunning = 0;
  const list: Gate<T>[] = Array.from({ length: n }, () => {
    let isStarted = false;
    let settle: { ok: (v: T) => void; ng: (e: unknown) => void } | null = null;
    const task = () => {
      isStarted = true;
      running += 1;
      maxRunning = Math.max(maxRunning, running);
      return new Promise<T>((ok, ng) => {
        settle = { ok, ng };
      }).finally(() => {
        running -= 1;
      });
    };
    const mustStart = () => {
      if (!settle) throw new Error('まだ出されていない task を終わらせようとした');
      return settle;
    };
    return {
      task,
      started: () => isStarted,
      succeed: (v: T) => mustStart().ok(v),
      fail: (e: unknown) => mustStart().ng(e),
    };
  });
  return {
    list,
    tasks: list.map((entry) => entry.task),
    running: () => running,
    maxRunning: () => maxRunning,
    /** 出された task の番号（0 から） */
    startedIndexes: () => list.flatMap((entry, i) => (entry.started() ? [i] : [])),
  };
}

/** 待っている Promise の続きを進める（task の終わり → 次の task を出す、までを流す） */
async function flush(): Promise<void> {
  for (let i = 0; i < 5; i += 1) {
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
}

/** settleInOrder の結果を、終わったか・値・失敗で見られるようにする（扱われない失敗にしない） */
function watch<T>(promise: Promise<T>) {
  const state: { done: boolean; value?: T; error?: unknown; failed: boolean } = { done: false, failed: false };
  promise.then(
    (value) => {
      state.done = true;
      state.value = value;
    },
    (error: unknown) => {
      state.done = true;
      state.failed = true;
      state.error = error;
    },
  );
  return state;
}

describe('同時に出す数の上限（T7-8-08。上限 4）', () => {
  it('S7-C2: 上限の値は 4（network.md §12.5・T7-8-08 で選んだ値。プールの 10 本のうち 6 本をほかの要求に残す）', () => {
    expect(PARALLEL_QUERY_LIMIT).toBe(4);
  });

  it('S7-C2: 上限を渡さない時、10 個の task のうち最初に出すのは先頭の 4 個だけで、同時に走る数の最大は 4（T7-8-08）', async () => {
    const g = gates<number>(10);
    const state = watch(settleInOrder<number[]>(g.tasks));
    await flush();
    expect(g.startedIndexes()).toEqual([0, 1, 2, 3]);
    expect(g.running()).toBe(4);
    // 終わらせながら最後まで流し、途中で 4 を超えないことを見る
    for (let i = 0; i < 10; i += 1) {
      g.list[i]!.succeed(i);
      await flush();
      expect(g.running(), `${i + 1} 個終わった時に走っている数`).toBeLessThanOrEqual(4);
    }
    expect(state.done).toBe(true);
    expect(g.maxRunning()).toBe(4);
  });

  it('S7-C2: 5つ目以降は空きが出るまで出さない — 1つ終わるごとに次の1つだけを出す（終わったのが先頭でなくても）（T7-8-08）', async () => {
    const g = gates<string>(7);
    const state = watch(settleInOrder<string[]>(g.tasks));
    await flush();
    expect(g.startedIndexes()).toEqual([0, 1, 2, 3]);

    // 3番目（番号 2）が先に終わる → 5つ目（番号 4）だけが出る
    g.list[2]!.succeed('c');
    await flush();
    expect(g.startedIndexes()).toEqual([0, 1, 2, 3, 4]);
    expect(g.running()).toBe(4);

    // 何も終わらない間は、次を出さない
    await flush();
    expect(g.startedIndexes()).toEqual([0, 1, 2, 3, 4]);

    // 5つ目（番号 4）が終わる → 6つ目（番号 5）だけが出る
    g.list[4]!.succeed('e');
    await flush();
    expect(g.startedIndexes()).toEqual([0, 1, 2, 3, 4, 5]);

    // 先頭（番号 0）が終わる → 7つ目（番号 6）が出る
    g.list[0]!.succeed('a');
    await flush();
    expect(g.startedIndexes()).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(state.done).toBe(false);

    for (const [i, v] of [
      [6, 'g'],
      [1, 'b'],
      [5, 'f'],
      [3, 'd'],
    ] as const) {
      g.list[i]!.succeed(v);
    }
    await flush();
    expect(state.done).toBe(true);
    expect(g.maxRunning()).toBe(4);
  });

  it('S7-C2: 上限を渡した時はその数まで（1 なら1つずつ順に、0 以下は 1 とみなす、task の数より大きければ全部を一度に）（T7-8-08）', async () => {
    for (const [limit, want] of [
      [1, 1],
      [0, 1],
      [-3, 1],
      [2, 2],
      [100, 6],
    ] as const) {
      const g = gates<number>(6);
      const state = watch(settleInOrder<number[]>(g.tasks, limit));
      await flush();
      expect(g.startedIndexes().length, `上限 ${limit} で最初に出した数`).toBe(want);
      for (let i = 0; i < 6; i += 1) {
        g.list[i]!.succeed(i);
        await flush();
      }
      expect(state.done, `上限 ${limit} で終わった`).toBe(true);
      expect(state.value).toEqual([0, 1, 2, 3, 4, 5]);
      expect(g.maxRunning(), `上限 ${limit} で同時に走った数の最大`).toBe(want);
    }
  });

  it('S7-C2: task が無ければ何も出さず、空の並びを返す', async () => {
    await expect(settleInOrder([] as const)).resolves.toEqual([]);
  });
});

describe('結果の順（T7-8-04）', () => {
  it('S7-C2: 終わる順が入力の順と違っても、結果は入力の順で返す', async () => {
    const g = gates<string>(6);
    const state = watch(settleInOrder<string[]>(g.tasks));
    await flush();
    // 後ろから終わらせる（出ている 4 個を逆順に → 残りも逆順に）
    for (const i of [3, 2, 1, 0, 5, 4]) {
      g.list[i]!.succeed(`r${i}`);
      await flush();
    }
    expect(state.done).toBe(true);
    expect(state.failed).toBe(false);
    expect(state.value).toEqual(['r0', 'r1', 'r2', 'r3', 'r4', 'r5']);
  });

  it('S7-C2: 型の違う結果も、それぞれの位置に入る（呼び出し側が分割代入で受ける形）', async () => {
    const [a, b, c, d, e] = await settleInOrder([
      async () => 1,
      async () => 'two',
      async () => [3],
      async () => ({ four: 4 }),
      async () => null,
    ] as const);
    expect([a, b, c, d, e]).toEqual([1, 'two', [3], { four: 4 }, null]);
  });
});

describe('途中の失敗（T7-8-06・T7-8-07）', () => {
  it('S7-C2: 1つが失敗したら、まだ出していない task は出さない（空きが出ても次を出さない）', async () => {
    const g = gates<number>(8);
    const state = watch(settleInOrder<number[]>(g.tasks));
    await flush();
    const boom = new Error('失敗 1');
    g.list[1]!.fail(boom);
    await flush();
    expect(g.startedIndexes(), '失敗の後に次を出した').toEqual([0, 1, 2, 3]);
    // ほかが終わって空きが出ても、次は出さない
    g.list[0]!.succeed(0);
    g.list[2]!.succeed(2);
    await flush();
    expect(g.startedIndexes()).toEqual([0, 1, 2, 3]);
    expect(state.done, '出したものがまだ走っている間に投げた').toBe(false);
    g.list[3]!.succeed(3);
    await flush();
    expect(state.done).toBe(true);
    expect(state.failed).toBe(true);
    expect(state.error).toBe(boom);
  });

  it('S7-C2: 失敗した時も、出したものがすべて終わるまで投げない（応答の時に走っている task は 0）（T7-8-07）', async () => {
    const g = gates<number>(4);
    const state = watch(settleInOrder<number[]>(g.tasks));
    await flush();
    g.list[0]!.fail(new Error('先頭の失敗'));
    await flush();
    for (const i of [3, 1]) {
      g.list[i]!.succeed(i);
      await flush();
      expect(state.done, `番号 ${i} の後もまだ走っているのに投げた`).toBe(false);
    }
    g.list[2]!.succeed(2);
    await flush();
    expect(state.done).toBe(true);
    expect(state.failed).toBe(true);
    expect(g.running()).toBe(0);
  });

  it('S7-C2: 失敗が複数ある時は、終わる順によらず出した順で最初の失敗を投げる（T7-8-07）', async () => {
    const g = gates<number>(4);
    const state = watch(settleInOrder<number[]>(g.tasks));
    await flush();
    const later = new Error('後に出した方の失敗');
    const earlier = new Error('先に出した方の失敗');
    // 後に出した方（番号 3）が先に失敗し、先に出した方（番号 1）が後から失敗する
    g.list[3]!.fail(later);
    await flush();
    g.list[1]!.fail(earlier);
    g.list[0]!.succeed(0);
    g.list[2]!.succeed(2);
    await flush();
    expect(state.done).toBe(true);
    expect(state.error).toBe(earlier);
  });

  it('S7-C2: 空きを待っていた 5つ目が失敗しても、その失敗を投げる（先に出したものは成功）', async () => {
    const g = gates<number>(6);
    const state = watch(settleInOrder<number[]>(g.tasks));
    await flush();
    g.list[0]!.succeed(0);
    await flush();
    expect(g.list[4]!.started()).toBe(true);
    const fifth = new Error('5つ目の失敗');
    g.list[4]!.fail(fifth);
    await flush();
    expect(g.list[5]!.started(), '失敗の後に 6つ目を出した').toBe(false);
    for (const i of [1, 2, 3]) g.list[i]!.succeed(i);
    await flush();
    expect(state.done).toBe(true);
    expect(state.error).toBe(fifth);
  });

  // 同期に投げる task: 走り手が task の呼び出しを try の外で行うと、同期の失敗が走り手から漏れ、Promise.all がすぐ失敗して、
  // 先に出した task の終わりを待たずに投げてしまう。先頭の task を gate で止めたまま確かめ、この誤りを見分ける
  it('S7-C2: 同期に投げる task（Promise を返す前に投げる）も失敗として受け止め、先に出した task が終わるまで投げない（T7-8-06・T7-8-07）', async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => unhandled.push(reason);
    process.on('unhandledRejection', onUnhandled);
    try {
      const g = gates<number>(1);
      const thrown = new Error('同期の失敗');
      const state = watch(
        settleInOrder<[number, never]>([
          g.list[0]!.task,
          () => {
            throw thrown;
          },
        ]),
      );
      await flush();
      expect(g.list[0]!.started()).toBe(true);
      expect(state.done, '先頭がまだ走っているのに投げた').toBe(false);
      g.list[0]!.succeed(1);
      await flush();
      expect(state.done).toBe(true);
      expect(state.failed).toBe(true);
      expect(state.error).toBe(thrown);
      expect(g.running()).toBe(0);
      expect(unhandled).toEqual([]);
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }
  });

  it('S7-C2: 同期に投げる task が最後にある時も、先に出した task の非同期の失敗を扱われない失敗にせず、出した順で最初の失敗を投げる（T7-8-06・T7-8-07）', async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => unhandled.push(reason);
    process.on('unhandledRejection', onUnhandled);
    try {
      const g = gates<number>(2);
      const thrown = new Error('同期の失敗');
      const later = new Error('後で返る非同期の失敗');
      const state = watch(
        settleInOrder<[number, number, never]>([
          g.list[0]!.task,
          g.list[1]!.task,
          () => {
            throw thrown;
          },
        ]),
      );
      await flush();
      // 同期に投げる task を最後に置いたので、先の2つは失敗の前に出る（3つ目も呼ばれて同期に投げ、出す順はここで尽きる）
      expect(g.startedIndexes()).toEqual([0, 1]);
      expect(state.done, '先に出した 2 つが走っているのに投げた').toBe(false);
      g.list[0]!.succeed(0);
      await flush();
      expect(state.done, '番号 1 がまだ走っているのに投げた').toBe(false);
      g.list[1]!.fail(later);
      await flush();
      expect(state.done).toBe(true);
      expect(state.failed).toBe(true);
      // 番号 1（非同期の失敗）は番号 2（同期の失敗）より先に出したので、こちらを投げる
      expect(state.error).toBe(later);
      expect(g.running()).toBe(0);
      expect(unhandled).toEqual([]);
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }
  });
});
