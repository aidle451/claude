// readBodyText（本文を上限のバイト数までしか読まずに文字列にする）の単体テスト。受入条件 S1-1-18・T1-1-06 の補強（サイクル2、開発 api C2 §6-1 の依頼）
// 期待の根拠: spec/openapi.yaml info.description「UTF-8 のバイト数で数える」「本文を上限までしか読まない」、
// ADR 0005「本文の大きさの上限」（413 REQUEST_REJECTED、ちょうど上限は受け付ける、ヘッダーの有無の2つの通り道）。
// 仕様に書かれていない振る舞い（数字でない長さのヘッダー、本文なし、先頭の BOM、不正なバイト列）は
// Request.text() と同じ結果を期待値とし、報告（sprint-1-C2-test-api-extra.md）に書いた。
// ただし「不正なバイト列」は Sprint 2 サイクル2 で 400 VALIDATION_ERROR に変わった（ADR 0005「Sprint 2 サイクル2 追記」、PG-2-11）
// サイクル3で追加: 本文を読む途中の失敗は 400 VALIDATION_ERROR、ただし包むのは読み取りそのものの失敗だけ
// （ADR 0005「Sprint 1 サイクル3 追記 › 本文を読む途中の失敗は 400」、受入条件 S1-1-05 (7)）。
// 読み手の解放は、上限超え・読み取りの失敗・最後まで読んだ時のどれでも行う（同 ADR の後片付け。設計 C3 §3.1）
import { ERROR_CODE } from '@scb/shared';
import { describe, expect, it } from 'vitest';
import { AppError } from '../errors';
import { brokenAfterFirstChunk as brokenBody, brokenFromStart } from '../test/broken-body';
import { readBodyText } from './read-body';

const URL_ = 'http://localhost/api/v1/session';
const LIMIT = 16;
const enc = new TextEncoder();

/** 要求を作る。headers に content-length を入れると、その値のまま送る */
function post(body: Uint8Array | ReadableStream<Uint8Array> | null, headers: Record<string, string> = {}): Request {
  return new Request(URL_, {
    method: 'POST',
    body,
    headers,
    ...(body instanceof ReadableStream ? { duplex: 'half' } : {}),
  } as RequestInit);
}

/** 413 REQUEST_REJECTED の AppError であることを確かめる */
async function expect413(p: Promise<unknown>): Promise<void> {
  const err = await p.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(AppError);
  expect((err as AppError).status).toBe(413);
  expect((err as AppError).code).toBe(ERROR_CODE.REQUEST_REJECTED);
}

/**
 * chunkSize バイトずつ出し続ける本文。取り出された量を数える。
 * 上限で止まらない実装でテストが終わらなくならないよう、安全のため 64KB 出したら閉じる（上限 16 バイトに対して実質終わりがない）
 */
const SAFETY_CAP = 64 * 1024;
function endless(chunkSize: number) {
  const counter = { pulled: 0 };
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (counter.pulled >= SAFETY_CAP) {
        controller.close();
        return;
      }
      counter.pulled += chunkSize;
      controller.enqueue(new Uint8Array(chunkSize).fill(0x20));
    },
  });
  return { stream, counter };
}

describe('readBodyText: 上限と数え方（S1-1-18）', () => {
  it('S1-1-18: ちょうど上限のバイト数の本文はそのまま文字列で返す（長さのヘッダーなし）', async () => {
    const body = 'a'.repeat(LIMIT);
    await expect(readBodyText(post(enc.encode(body)), LIMIT)).resolves.toBe(body);
  });

  it('S1-1-18: 上限を1バイト超える本文は 413（長さのヘッダーなし）', async () => {
    await expect413(readBodyText(post(enc.encode('a'.repeat(LIMIT + 1))), LIMIT));
  });

  it('S1-1-18: 文字数ではなく UTF-8 のバイト数で数える（「あ」6文字=18バイト > 16 は 413、5文字=15バイトは通る）', async () => {
    await expect413(readBodyText(post(enc.encode('あ'.repeat(6))), LIMIT));
    await expect(readBodyText(post(enc.encode('あ'.repeat(5))), LIMIT)).resolves.toBe('あ'.repeat(5));
  });

  it('S1-1-18: 長さのヘッダーが正しく上限以下ならそのまま返し、上限を超えていれば 413', async () => {
    const ok = 'b'.repeat(LIMIT);
    await expect(readBodyText(post(enc.encode(ok), { 'content-length': String(LIMIT) }), LIMIT)).resolves.toBe(ok);
    await expect413(
      readBodyText(post(enc.encode('b'.repeat(LIMIT + 1)), { 'content-length': String(LIMIT + 1) }), LIMIT),
    );
  });

  it('S1-1-18: 長さのヘッダーが上限を超えていれば、本文を読まずに 413（取り出しが起きない）', async () => {
    const { stream, counter } = endless(8);
    const req = post(stream, { 'content-length': String(LIMIT + 1) });
    await expect413(readBodyText(req, LIMIT));
    // ReadableStream は作った時点で既定の高水位（1チャンク）まで pull することがあるため、「読み進めていない」ことを
    // 「本文が使われていない」と「取り出された量が上限以下」で確かめる
    expect(req.bodyUsed).toBe(false);
    expect(counter.pulled).toBeLessThanOrEqual(LIMIT);
  });

  it('S1-1-18: 長さのヘッダーが実際の本文より小さい要求でも、実際に読んだバイト数で上限を守り 413', async () => {
    // ヘッダーは上限以下（4）と申告するが、実際の本文は上限を超える
    await expect413(readBodyText(post(enc.encode('c'.repeat(LIMIT * 4)), { 'content-length': '4' }), LIMIT));
  });

  it('S1-1-18: 長さのヘッダーが小さく申告され、本文が終わりなく続いても、上限を超えた時点で読むのをやめる', async () => {
    const { stream, counter } = endless(8);
    await expect413(readBodyText(post(stream, { 'content-length': '4' }), LIMIT));
    // 上限 16 を超えるのは 3チャンク目（24バイト）。読むのをやめた後に先読みされる分を見込んでも上限の数倍に収まる
    expect(counter.pulled).toBeLessThanOrEqual(LIMIT * 4);
  });

  it('S1-1-18: 長さのヘッダーが無く、本文が終わりなく続いても、上限を超えた時点で読むのをやめる', async () => {
    const { stream, counter } = endless(8);
    await expect413(readBodyText(post(stream), LIMIT));
    expect(counter.pulled).toBeLessThanOrEqual(LIMIT * 4);
  });

  it('S1-1-18: 長さのヘッダーが数字でない値でも例外にせず、実際に読んだバイト数で判定する', async () => {
    for (const value of ['abc', '-1', '1e3', '12a', '0x10', '']) {
      const small = post(enc.encode('ok'), { 'content-length': value });
      await expect(readBodyText(small, LIMIT), `content-length=${JSON.stringify(value)}`).resolves.toBe('ok');
      const big = post(enc.encode('d'.repeat(LIMIT + 1)), { 'content-length': value });
      await expect413(readBodyText(big, LIMIT));
    }
  });

  it('S1-1-18: 長さのヘッダーが数字でない値で、本文が終わりなく続いても上限で止まる', async () => {
    const { stream, counter } = endless(8);
    await expect413(readBodyText(post(stream, { 'content-length': 'abc' }), LIMIT));
    expect(counter.pulled).toBeLessThanOrEqual(LIMIT * 4);
  });
});

describe('readBodyText: 文字への変換（Request.text() と同じ結果）', () => {
  it('S1-1-18: 本文の無い要求は空文字', async () => {
    await expect(readBodyText(new Request(URL_, { method: 'POST' }), LIMIT)).resolves.toBe('');
    await expect(readBodyText(new Request(URL_, { method: 'GET' }), LIMIT)).resolves.toBe('');
  });

  it('S1-1-18: 長さ0の本文は空文字', async () => {
    await expect(readBodyText(post(new Uint8Array(0), { 'content-length': '0' }), LIMIT)).resolves.toBe('');
  });

  it('S1-1-18: 先頭の UTF-8 の BOM は落とす（BOM の3バイトも上限の数に入る）', async () => {
    const withBom = new Uint8Array([0xef, 0xbb, 0xbf, ...enc.encode('{"a":1}')]);
    const text = await readBodyText(post(withBom), LIMIT);
    expect(text).toBe('{"a":1}');
    expect(text).toBe(await post(withBom).text());
    // BOM 3バイト + 14バイト = 17 > 16
    await expect413(readBodyText(post(new Uint8Array([0xef, 0xbb, 0xbf, ...enc.encode('e'.repeat(14))])), LIMIT));
  });

  it('S1-1-18: 先頭以外の BOM は落とさない', async () => {
    const bytes = new Uint8Array([...enc.encode('x'), 0xef, 0xbb, 0xbf, ...enc.encode('y')]);
    await expect(readBodyText(post(bytes), LIMIT)).resolves.toBe(await post(bytes).text());
  });

  // Sprint 2 サイクル2 の読み替え（sprint-2.md 受入条件の冒頭、ADR 0005「Sprint 2 サイクル2 追記」、PG-2-11）:
  // 「不正な UTF-8 の並びは置換文字にする（例外にしない）」の期待を「400 VALIDATION_ERROR の AppError」に読み替えた（値を変える唯一の読み替え）
  it('S1-1-18・PG-2-11: 不正な UTF-8 の並び（0xFF）は 400 VALIDATION_ERROR の AppError（置き換え文字にして受け付けない）', async () => {
    const err = await caught(readBodyText(post(new Uint8Array([0x61, 0xff, 0x62])), LIMIT));
    expect(err, '例外にならず置き換え文字で受け付けた').toBeInstanceOf(AppError);
    expect((err as AppError).status).toBe(400);
    expect((err as AppError).code).toBe(ERROR_CODE.VALIDATION_ERROR);
  });

  it.each<[string, number[]]>([
    ['途中で切れた並び（E3 81 の後に ASCII）', [0x61, 0xe3, 0x81, 0x62]],
    ['本文の最後で切れた並び（E3 81 で終わる）', [0x61, 0xe3, 0x81]],
    ['サロゲートを UTF-8 の形で書いた並び（ED A0 80）', [0x61, 0xed, 0xa0, 0x80]],
    ['必要より長い書き方（C0 AF）', [0x61, 0xc0, 0xaf]],
    ['U+10FFFF を超える値（F4 90 80 80）', [0x61, 0xf4, 0x90, 0x80, 0x80]],
    ['単独の続きのバイト（80）', [0x80, 0x61]],
  ])('PG-2-11: %s は 400 VALIDATION_ERROR の AppError', async (_label, bytes) => {
    const err = await caught(readBodyText(post(new Uint8Array(bytes)), LIMIT));
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).status).toBe(400);
    expect((err as AppError).code).toBe(ERROR_CODE.VALIDATION_ERROR);
  });

  it('PG-2: チャンクの境目で、最後のチャンクが多バイト文字の途中で終わる本文は 400（読み終えた時に残りを確かめる）（PG-2-11）', async () => {
    const bytes = enc.encode('あい'); // 6バイト。最後の1バイトを落として送る
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes.slice(0, 2));
        controller.enqueue(bytes.slice(2, 5));
        controller.close();
      },
    });
    const err = await caught(readBodyText(post(stream), LIMIT));
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).status).toBe(400);
    expect((err as AppError).code).toBe(ERROR_CODE.VALIDATION_ERROR);
  });

  it('PG-2: 正しく UTF-8 で書いた置き換え文字 U+FFFD（EF BF BD）はそのまま文字にする（断らない）（PG-2-11）', async () => {
    await expect(readBodyText(post(new Uint8Array([0x61, 0xef, 0xbf, 0xbd, 0x62])), LIMIT)).resolves.toBe('a�b');
  });

  it('PG-2: 上限を超えた本文は、正しくない並びを含んでいても 413（大きさの確認が先）（PG-2-11）', async () => {
    const bytes = new Uint8Array(LIMIT + 1).fill(0x61);
    bytes[0] = 0xff;
    await expect413(readBodyText(post(bytes), LIMIT));
  });

  it('S1-1-18: 多バイトの文字がチャンクの境目で分かれても正しく文字にする', async () => {
    const bytes = enc.encode('あい'); // 6バイト
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes.slice(0, 2));
        controller.enqueue(bytes.slice(2, 4));
        controller.enqueue(bytes.slice(4));
        controller.close();
      },
    });
    await expect(readBodyText(post(stream), LIMIT)).resolves.toBe('あい');
  });
});

/** 最初のかたまりを出した後、次の読み取りで失敗する本文（作り方と注意は src/test/broken-body.ts。結合のテストと共通） */
function streamFailingAfter(first: Uint8Array): ReadableStream<Uint8Array> {
  return brokenBody(first).stream;
}

/** 例外を取り出す（解決した時は undefined） */
async function caught(p: Promise<unknown>): Promise<unknown> {
  return p.then(
    () => undefined,
    (e: unknown) => e,
  );
}

describe('readBodyText: 本文を読む途中の失敗（S1-1-05 (7)。サイクル3で追加）', () => {
  it('S1-1-05: 最初のかたまりの後に読み取りが失敗したら 400 VALIDATION_ERROR の AppError（長さのヘッダーなし）', async () => {
    const err = await caught(readBodyText(post(streamFailingAfter(enc.encode('{"peerId":"'))), LIMIT));
    expect(err, '読み取りの失敗が AppError に包まれていない（500 とログになる）').toBeInstanceOf(AppError);
    expect((err as AppError).status).toBe(400);
    expect((err as AppError).code).toBe(ERROR_CODE.VALIDATION_ERROR);
  });

  it('S1-1-05: 長さのヘッダーが上限以下で付いていても、読み取りの失敗は 400 VALIDATION_ERROR', async () => {
    const err = await caught(
      readBodyText(post(streamFailingAfter(enc.encode('{"a"')), { 'content-length': '10' }), LIMIT),
    );
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).status).toBe(400);
    expect((err as AppError).code).toBe(ERROR_CODE.VALIDATION_ERROR);
  });

  it('S1-1-05: 最初の読み取りから失敗しても 400 VALIDATION_ERROR', async () => {
    const err = await caught(readBodyText(post(brokenFromStart()), LIMIT));
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).status).toBe(400);
  });

  it('S1-1-18: 上限を超えた後に読み取りが失敗する本文は 413 のまま（上限を超えた時点で読むのをやめる）', async () => {
    // 1回目で上限を超えるかたまりを出し、2回目で失敗する。上限超えで止まるので失敗には届かない
    await expect413(readBodyText(post(streamFailingAfter(enc.encode('f'.repeat(LIMIT + 1)))), LIMIT));
  });

  it('S1-1-05: 範囲の線引き — すでに読み終えた（text() を呼んだ）Request を渡すと AppError 以外の例外になる（プログラムの誤りは 400 に包まず 500・ログありのまま）', async () => {
    const req = post(enc.encode('{"a":1}'));
    await req.text();
    const err = await caught(readBodyText(req, LIMIT));
    expect(err, '例外にならず値が返った').toBeDefined();
    expect(err).not.toBeInstanceOf(AppError);
  });
});

describe('readBodyText: 読み手の解放（後片付け。サイクル3で追加）', () => {
  it('S1-1-18: 最後まで読んだ後・上限を超えた後・読み取りが失敗した後のどれでも、本文の流れのロックが外れている', async () => {
    const done = post(enc.encode('ok'));
    await readBodyText(done, LIMIT);
    expect(done.body?.locked, '最後まで読んだ後に読み手を解放していない').toBe(false);

    const big = post(enc.encode('g'.repeat(LIMIT + 1)));
    await caught(readBodyText(big, LIMIT));
    expect(big.body?.locked, '上限を超えた後に読み手を解放していない').toBe(false);

    const broken = post(streamFailingAfter(enc.encode('{')));
    await caught(readBodyText(broken, LIMIT));
    expect(broken.body?.locked, '読み取りが失敗した後に読み手を解放していない').toBe(false);
  });
});
