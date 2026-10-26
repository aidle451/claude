// テスト用: 本文を読む途中で失敗する要求の本文（送り手が途中で接続を切った場合の模擬。受入条件 S1-1-05 (7)）
// 単体（http/read-body.test.ts）と結合（routes/session-body-limit.test.ts）で同じものを使う（サイクル3 テスト設計レビューの提案）。
// Sprint 2 以降で本文を読む API（申請など）のテストもこれを使う
//
// 作り方の注意: start() の中で enqueue と error() を続けて呼ぶと、まだ読まれていないかたまりが捨てられ、
// 「途中まで読めた」形にならない（最初の読み取りから失敗する）。そのため 1回目の pull でかたまりを出し、
// 2回目の pull で error() する。counter.pulls で何回取り出されたかを数え、読み取りが失敗の時点まで進んだかを確かめる

/** 最初のかたまり first を出した後、次の読み取りで失敗する本文 */
export function brokenAfterFirstChunk(first: Uint8Array | string): {
  stream: ReadableStream<Uint8Array>;
  counter: { pulls: number };
} {
  const bytes = typeof first === 'string' ? new TextEncoder().encode(first) : first;
  const counter = { pulls: 0 };
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      counter.pulls += 1;
      if (counter.pulls === 1) {
        controller.enqueue(bytes);
        return;
      }
      controller.error(new Error('送り手が接続を切りました（テストの模擬）'));
    },
  });
  return { stream, counter };
}

/** 最初の読み取りから失敗する本文 */
export function brokenFromStart(): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      controller.error(new Error('送り手が接続を切りました（テストの模擬）'));
    },
  });
}
