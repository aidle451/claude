// マイグレーションのテスト（ADR 0004）
// - 接続できないエラーの判定（isConnectionError）: DB 不要の純関数テスト。受入条件 S0-1-29〜32, 41
// - runMigrations の同時実行: 一時データベースを作って確かめる DB テスト。受入条件 S0-1-50
import { randomBytes } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { resolveTestDatabaseUrl } from '../test/db';
import { createDb } from './client';
import { MIGRATIONS_FOLDER, isConnectionError, runMigrations } from './migrate';

// pg が code を付けずに投げるエラーの文言。
// 受入条件は「導入した pg の版の実際の文言で作る」。下の「pg の版の文言の固定」の describe のテストで、
// node_modules の pg・pg-pool のソースに同じ文字列があることを確かめて版のずれを検知する。
// 文言ごとに出どころのパッケージが違う（下の各定数のコメント）。文言が見つからないときは、まず
// どのパッケージのどのファイルにあった文言かを確かめてから定数を直す。
/** pg-pool: プールの取得待ちのタイムアウト（connectionTimeoutMillis 超過） */
const POOL_TIMEOUT_MESSAGE = 'timeout exceeded when trying to connect';
/**
 * pg-pool: プール経由のクライアント接続タイムアウト（cause に元のエラーを持つ）。
 * pg 本体（pg/lib/client.js）の文言は 'timeout expired' だが、計画では pg.Pool で接続するため、
 * 実際に届くのは pg-pool が包んだこの文言。pg 本体の文言に置き換えないこと。
 */
const CLIENT_TIMEOUT_MESSAGE = 'Connection terminated due to connection timeout';
/** pg: 接続断（pg/lib/client.js） */
const TERMINATED_MESSAGE = 'Connection terminated unexpectedly';

/** code 付きの Error を作る */
function errorWithCode(code: string, message = 'エラー'): Error {
  return Object.assign(new Error(message), { code });
}

/** ディレクトリ配下の .js ファイルの中身をすべて連結して返す */
function readAllJs(dir: string): string {
  let out = '';
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      out += readAllJs(path);
    } else if (name.endsWith('.js')) {
      out += readFileSync(path, 'utf8');
    }
  }
  return out;
}

describe('isConnectionError: 接続できない＝再試行するもの（true）', () => {
  it.each(['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN'])('S0-1: code が %s の Error は true（S0-1-29）', (code) => {
    expect(isConnectionError(errorWithCode(code))).toBe(true);
  });

  it('S0-1: SQLSTATE 57P03（DB が起動処理中）の Error は true（S0-1-30）', () => {
    expect(isConnectionError(errorWithCode('57P03', 'the database system is starting up'))).toBe(true);
  });

  it('S0-1: pg のプールの取得待ちタイムアウトの Error は true（S0-1-30）', () => {
    expect(isConnectionError(new Error(POOL_TIMEOUT_MESSAGE))).toBe(true);
  });

  it('S0-1: pg-pool 経由のクライアント接続タイムアウトの Error は true（S0-1-30）', () => {
    expect(isConnectionError(new Error(CLIENT_TIMEOUT_MESSAGE))).toBe(true);
  });

  it('S0-1: SQLSTATE 57P01（管理者による停止）の Error は true（S0-1-41）', () => {
    expect(isConnectionError(errorWithCode('57P01', 'terminating connection due to administrator command'))).toBe(true);
  });

  it('S0-1: pg が接続断で投げる「Connection terminated unexpectedly」の Error は true（S0-1-41）', () => {
    expect(isConnectionError(new Error(TERMINATED_MESSAGE))).toBe(true);
  });

  it('S0-1: cause に code が ECONNREFUSED の Error を持つ Error は true（S0-1-31）', () => {
    const wrapped = new Error('マイグレーションに失敗', { cause: errorWithCode('ECONNREFUSED') });
    expect(isConnectionError(wrapped)).toBe(true);
  });

  it('S0-1: errors に code が ECONNREFUSED の Error を含む AggregateError は true（S0-1-31）', () => {
    const aggregate = new AggregateError([new Error('別の失敗'), errorWithCode('ECONNREFUSED')], '複数の接続に失敗');
    expect(isConnectionError(aggregate)).toBe(true);
  });

  it('S0-1: cause の中の AggregateError に接続拒否が含まれていても true（S0-1-31）', () => {
    const wrapped = new Error('マイグレーションに失敗', {
      cause: new AggregateError([errorWithCode('ECONNREFUSED')], '複数の接続に失敗'),
    });
    expect(isConnectionError(wrapped)).toBe(true);
  });
});

describe('isConnectionError: それ以外＝起動を中止するもの（false）', () => {
  it('S0-1: SQLSTATE 28P01（認証失敗）の Error は false（S0-1-32）', () => {
    expect(isConnectionError(errorWithCode('28P01', '認証に失敗しました'))).toBe(false);
  });

  it('S0-1: SQLSTATE 42P01（SQL エラー）の Error は false（S0-1-32）', () => {
    expect(isConnectionError(errorWithCode('42P01', 'relation does not exist'))).toBe(false);
  });

  it('S0-1: code の無い Error は false（S0-1-32）', () => {
    expect(isConnectionError(new Error('想定外の失敗'))).toBe(false);
  });

  it.each([
    ['文字列 x', 'x'],
    ['undefined', undefined],
    ['null', null],
  ])('S0-1: Error でない値（%s）は例外を投げずに false（S0-1-32）', (_label, value) => {
    expect(() => isConnectionError(value)).not.toThrow();
    expect(isConnectionError(value)).toBe(false);
  });

  it('S0-1: cause に 28P01 を持つ Error は false（中を見ても接続エラーでなければ false）（S0-1-32）', () => {
    const wrapped = new Error('マイグレーションに失敗', { cause: errorWithCode('28P01') });
    expect(isConnectionError(wrapped)).toBe(false);
  });

  it('S0-1: 自分自身を cause に持つ Error でも例外を投げずに false（循環で止まらない）（S0-1-32）', () => {
    const err = new Error('循環') as Error & { cause?: unknown };
    err.cause = err;
    expect(() => isConnectionError(err)).not.toThrow();
    expect(isConnectionError(err)).toBe(false);
  });

  it('S0-1: 2つの Error が互いを cause に持つ循環でも例外を投げずに false（自分自身の比較だけでは止まらない循環）（S0-1-32）', () => {
    const a = new Error('循環A') as Error & { cause?: unknown };
    const b = new Error('循環B') as Error & { cause?: unknown };
    a.cause = b;
    b.cause = a;
    expect(() => isConnectionError(a)).not.toThrow();
    expect(isConnectionError(a)).toBe(false);
    expect(isConnectionError(b)).toBe(false);
  });

  it('S0-1: errors に自分自身を含む AggregateError でも例外を投げずに false（S0-1-32）', () => {
    const errors: unknown[] = [new Error('別の失敗')];
    const aggregate = new AggregateError(errors, '複数の失敗');
    // AggregateError は渡した配列を複製して持つため、作った後の errors に自分自身を足す
    (aggregate.errors as unknown[]).push(aggregate);
    expect(aggregate.errors).toContain(aggregate);
    expect(() => isConnectionError(aggregate)).not.toThrow();
    expect(isConnectionError(aggregate)).toBe(false);
  });

  it('S0-1: SQLSTATE 57014（文のタイムアウトによる取り消し）の Error は、メッセージに timeout を含んでも false（S0-1-32）', () => {
    // メッセージを /timeout/i で緩く調べる実装を検知する。再試行の対象にすると無限に再試行する（ADR 0004）
    expect(isConnectionError(errorWithCode('57014', 'canceling statement due to statement timeout'))).toBe(false);
  });
});

describe('pg の版の文言の固定', () => {
  const req = createRequire(import.meta.url);
  const pgMain = req.resolve('pg');
  const pgSource = readAllJs(dirname(pgMain));
  const poolMain = createRequire(pgMain).resolve('pg-pool');
  const poolSource = readFileSync(poolMain, 'utf8');

  it('S0-1: プールの取得待ちタイムアウトの文言が、導入済みの pg-pool のソースに存在する（S0-1-30）', () => {
    expect(poolSource, 'pg-pool の版で文言が変わった。テストの定数と isConnectionError を合わせる').toContain(
      POOL_TIMEOUT_MESSAGE,
    );
  });

  it('S0-1: プール経由のクライアント接続タイムアウトの文言が、導入済みの pg-pool（または pg）のソースに存在する（S0-1-30）', () => {
    // 出どころは pg-pool（pg-pool/index.js）。版の変更で pg 側へ移っても検知できるよう両方を探す
    expect(
      `${poolSource}
${pgSource}`,
      'pg-pool・pg の版で文言が変わった。まず node_modules の pg-pool と pg のどちらにある文言かを確かめ、' +
        'pg.Pool 経由で実際に届く文言に定数と isConnectionError を合わせる（pg 本体の timeout expired に置き換えない）',
    ).toContain(CLIENT_TIMEOUT_MESSAGE);
  });

  it('S0-1: 接続断の文言が、導入済みの pg のソースに存在する（S0-1-41）', () => {
    expect(pgSource, 'pg の版で文言が変わった。テストの定数と isConnectionError を合わせる').toContain(
      TERMINATED_MESSAGE,
    );
  });
});

describe('runMigrations の同時実行', () => {
  // scb_test そのものを使うと、適用済みのため競合が起きず、ほかのテストのデータにも触れてしまう。
  // そこで、テスト用 DB と同じサーバーに空の一時データベースを毎回作り、終わったら消す。
  // drizzle は履歴を drizzle スキーマに、業務テーブルを public に作るため、一時スキーマでは分離できない
  const created: string[] = [];
  const pools: pg.Pool[] = [];
  /** テスト用 DB への接続（一時データベースの作成・削除に使う） */
  let admin: pg.Pool;

  /** テスト用 DB の接続 URL の DB 名だけを差し替える（パスワードは URL に含まれず PGPASSWORD から読まれる） */
  function urlFor(dbName: string): string {
    const url = new URL(resolveTestDatabaseUrl(process.env));
    url.pathname = `/${dbName}`;
    return url.toString();
  }

  /** 空の一時データベースを作る。名前は _test で終わり、実行ごとに異なる */
  async function createEmptyDatabase(): Promise<string> {
    const name = `scb_mig_race_${process.pid}_${randomBytes(4).toString('hex')}_test`;
    // 名前は英小文字・数字・_ だけから作るため、識別子として二重引用符で囲めば安全
    await admin.query(`CREATE DATABASE "${name}"`);
    created.push(name);
    return name;
  }

  /** この回の一時データベースへの接続を閉じてから、一時データベースを消す */
  async function cleanUp(): Promise<void> {
    for (const pool of pools.splice(0)) {
      await pool.end().catch(() => undefined);
    }
    for (const name of created.splice(0)) {
      await admin.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
    }
  }

  // 時間がかかる理由と、ここで先にチェックポイントを取る理由（Sprint 2 C1 動作確認の要修正2）:
  // DROP DATABASE は PostgreSQL の中で「即時のチェックポイント」を要求し、その完了を待つ（待機の名前は CheckpointDone）。
  // チェックポイントは DB サーバー全体の書き込みをディスクに同期するため、前に流れたテストファイルの reset
  // （業務10テーブルの TRUNCATE。1回で約50ファイルを作り直す）が積んだ同期待ちを、最初の DROP がまとめて払う。
  // 全件の実行では約1万5千ファイル・約9秒（Docker Desktop のボリューム上）になり、既定 10 秒の afterEach を超えていた。
  // その支払いをここで上限を明示して先に済ませ、本体と後片付けの DROP を速くする（DB の設定は変えない）
  beforeAll(async () => {
    admin = createDb(resolveTestDatabaseUrl(process.env)).pool;
    await admin.query('CHECKPOINT');
  }, 120_000);

  // 本体が途中で失敗した時の後片付け（成功した時は本体の最後で消し終わっている）。
  // DROP がチェックポイントを待つため、既定の 10 秒ではなく本体と同じ上限を渡す
  afterEach(async () => {
    await cleanUp();
  }, 60_000);

  afterAll(async () => {
    await admin?.end();
  });

  it('S0-1: 空の DB に対して runMigrations を2つ同時に実行すると、両方とも成功し、マイグレーションは1回だけ適用される（S0-1-50）', async () => {
    const journal = JSON.parse(readFileSync(join(MIGRATIONS_FOLDER, 'meta', '_journal.json'), 'utf8')) as {
      entries: unknown[];
    };
    const expectedCount = journal.entries.length;
    expect(expectedCount).toBeGreaterThan(0);

    // 1回だけだと偶然すれ違って成功することがあるため、空の DB を作り直して3回確かめる
    for (let round = 1; round <= 3; round += 1) {
      const name = await createEmptyDatabase();
      // 別々のプール＝別々の接続から同時に呼ぶ（api の起動時マイグレーションと db:migrate が重なる状況）
      const a = createDb(urlFor(name));
      const b = createDb(urlFor(name));
      pools.push(a.pool, b.pool);

      // runMigrations はプールを受け取る形（コードレビュー R3 の修正の方向性）
      const results = await Promise.allSettled([runMigrations(a.pool), runMigrations(b.pool)]);
      const failures = results.flatMap((r) => {
        if (r.status === 'fulfilled') {
          return [];
        }
        // drizzle は pg のエラーを包むため、SQLSTATE は cause の code にある
        const reason = r.reason as { code?: unknown; message?: unknown; cause?: { code?: unknown } };
        return [`code=${String(reason?.code ?? reason?.cause?.code)} message=${String(reason?.message)}`];
      });
      expect(failures, `${round}回目: 同時実行の片方または両方が失敗した`).toEqual([]);

      const history = await a.pool.query<{ hash: string }>('SELECT hash FROM drizzle.__drizzle_migrations');
      expect(history.rowCount, `${round}回目: 適用履歴の件数がマイグレーションの件数と違う`).toBe(expectedCount);
      expect(
        new Set(history.rows.map((r) => r.hash)).size,
        `${round}回目: 同じマイグレーションの履歴が重複している`,
      ).toBe(expectedCount);

      // 業務テーブルが作られている（マイグレーションが実際に適用された）
      const tables = await a.pool.query<{ n: number }>(
        "SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'peers'",
      );
      expect(tables.rows[0]?.n, `${round}回目: peers テーブルが無い`).toBe(1);

      // 次の回の前に、この回の接続を閉じて一時データベースを消す（失敗した時は afterEach が消す）
      await cleanUp();
    }
    // 一時データベースが残っていない
    const left = await admin.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM pg_database WHERE starts_with(datname, $1)',
      [`scb_mig_race_${process.pid}_`],
    );
    expect(left.rows[0]?.n, '一時データベースが残っている').toBe(0);
  }, 60_000);
});
