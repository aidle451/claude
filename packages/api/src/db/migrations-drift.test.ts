// schema.ts とコミット済みのマイグレーションのずれ（db:generate の実行忘れ）を検知するテスト。受入条件 T1-4-01（T1-4-02 は手動）
//
// 方法: db/migrations/ を一時ディレクトリに写し、そこへ向けて drizzle-kit generate を実行する。
// schema.ts とマイグレーションが一致していれば新しいファイルは作られない。db/migrations/ には書き込まない
// 注意: drizzle-kit 0.31 は --out・--schema の絶対パスの前に「./」を付けて読み損なう（エラーでも終了コード0）ため、
//       api のディレクトリからの相対パスで渡す
import { execFile } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterAll, describe, expect, it } from 'vitest';

const run = promisify(execFile);

const API_DIR = fileURLToPath(new URL('../../', import.meta.url));
const ROOT_DIR = fileURLToPath(new URL('../../../../', import.meta.url));
const MIGRATIONS_DIR = fileURLToPath(new URL('../../../../db/migrations/', import.meta.url));
const SCHEMA_PATH = fileURLToPath(new URL('./schema.ts', import.meta.url));

const HINT =
  'schema.ts とコミット済みのマイグレーションが一致しません。docker compose exec api npm run db:generate を実行し、生成された db/migrations/ の変更をコミットしてください';

/** ディレクトリの中のファイルを、相対パス → 中身 の Map にする */
function snapshotDir(dir: string): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (d: string) => {
    for (const name of readdirSync(d)) {
      const p = join(d, name);
      if (statSync(p).isDirectory()) walk(p);
      else out.set(relative(dir, p).replace(/\\/g, '/'), readFileSync(p, 'utf8'));
    }
  };
  walk(dir);
  return out;
}

const tempDirs: string[] = [];

afterAll(() => {
  for (const d of tempDirs) rmSync(d, { recursive: true, force: true });
});

/** コミット済みのマイグレーションの写しに対して generate し、増えた・変わったファイルと出力を返す */
async function generateAgainstCopy(schemaPath: string) {
  const work = mkdtempSync(join(tmpdir(), 'scb-drift-'));
  tempDirs.push(work);
  const out = join(work, 'migrations');
  cpSync(MIGRATIONS_DIR, out, { recursive: true });
  const before = snapshotDir(out);
  const { stdout, stderr } = await run(
    'npx',
    [
      '--no-install',
      'drizzle-kit',
      'generate',
      '--dialect',
      'postgresql',
      '--schema',
      relative(API_DIR, schemaPath),
      '--out',
      relative(API_DIR, out),
    ],
    {
      cwd: API_DIR,
      timeout: 60_000,
      // 一時ディレクトリに置いたスキーマからも drizzle-orm を読めるようにする
      env: { ...process.env, NODE_PATH: [join(ROOT_DIR, 'node_modules'), join(API_DIR, 'node_modules')].join(':') },
    },
  );
  const after = snapshotDir(out);
  return {
    added: [...after.keys()].filter((k) => !before.has(k)),
    changed: [...before.keys()].filter((k) => after.get(k) !== before.get(k)),
    output: `${stdout}\n${stderr}`,
    work,
  };
}

describe('マイグレーションのずれ', () => {
  it(
    'T1-4: schema.ts とコミット済みのマイグレーションが一致し、一時ディレクトリで generate しても新しいマイグレーションができない（db/migrations/ には書き込まない）（T1-4-01）',
    async () => {
      const committed = snapshotDir(MIGRATIONS_DIR);
      const result = await generateAgainstCopy(SCHEMA_PATH);
      expect({ added: result.added, changed: result.changed }, HINT).toEqual({ added: [], changed: [] });
      // drizzle-kit が読み損なって何もしなかった場合に素通りしないよう、「変更なし」と判定したことを確かめる
      expect(result.output, `drizzle-kit の出力: ${result.output}`).toMatch(/No schema changes/);
      // 本物の db/migrations/ は変わっていない
      expect(snapshotDir(MIGRATIONS_DIR)).toEqual(committed);
    },
    90_000,
  );

  it(
    'T1-4: 検知の確認として、列を1つ足したスキーマの写しで generate すると新しいマイグレーションができる（T1-4-01・T1-4-02 の補助）',
    async () => {
      const committed = snapshotDir(MIGRATIONS_DIR);
      const work = mkdtempSync(join(tmpdir(), 'scb-drift-schema-'));
      tempDirs.push(work);
      const source = readFileSync(SCHEMA_PATH, 'utf8');
      const marker = "bio: text('bio').notNull().default(''),";
      expect(source, 'schema.ts の peers.bio の行が見つからない（テストの前提が変わった）').toContain(marker);
      const modified = join(work, 'schema.ts');
      writeFileSync(modified, source.replace(marker, `${marker}\n    driftCheck: text('drift_check'),`));

      const result = await generateAgainstCopy(modified);
      expect(result.added.some((k) => k.endsWith('.sql'))).toBe(true);
      expect(snapshotDir(MIGRATIONS_DIR)).toEqual(committed);
    },
    90_000,
  );
});
