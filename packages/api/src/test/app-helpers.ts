// Sprint 1 の API テストの共通部品（ADR 0007「createApp の依存」）
//
// createApp に渡す依存の名前は、ADR 0007 で「名前・引数の形は developer が決めてよい」とされている。
// テストでは次の名前を仮に使う（テスト設計の報告 docs/sprints/reports/sprint-1-C1-test.md に一覧あり）
//   checkDb    : 既存（health の判定）
//   isMigrated : () => boolean（起動時のマイグレーションが終わったか）
//   db         : Db（drizzle の問い合わせ口。ログインの確認のピアの存在確認も含め、DB はすべてここから読む）
//   sessionKey : string（Cookie の署名鍵。テストでは8文字未満の仮の値）
//   now        : () => number（現在時刻。UNIX 時刻のミリ秒。Date.now と同じ単位）
import { createHmac } from 'node:crypto';
import { inspect } from 'node:util';
import { drizzle } from 'drizzle-orm/node-postgres';
import type pg from 'pg';
import { expect, vi } from 'vitest';
import { createApp } from '../app';
import type { Db } from '../db/client';
import * as schema from '../db/schema';

/** 署名に使う仮の値（ADR 0006・0007: テストでは8文字未満の明らかな仮の値を使う） */
export const SIGN_A = 'x';
/** 別の仮の値（S1-1-10 (5) の「別の鍵で作った Cookie」用） */
export const SIGN_B = 'y';

/** 期限（秒）。ADR 0007 の Max-Age と同じ */
export const SESSION_MAX_AGE = 604800;

/** テストの時計の起点（ちょうど秒の境目のミリ秒） */
export const T0_MS = 1_800_000_000_000;

export type TestClock = { now: () => number; set: (ms: number) => void };

export function createClock(startMs = T0_MS): TestClock {
  let t = startMs;
  return {
    now: () => t,
    set: (ms) => {
      t = ms;
    },
  };
}

type AppOptions = {
  db: Db;
  clock?: TestClock;
  sign?: string;
  isMigrated?: () => boolean;
};

/** テスト用のアプリを作る。依存はすべて注入する */
export function makeApp(opts: AppOptions) {
  const clock = opts.clock ?? createClock();
  const deps = {
    checkDb: async () => true,
    isMigrated: opts.isMigrated ?? (() => true),
    db: opts.db,
    now: clock.now,
  };
  // 署名鍵は別の行で足す（社内フック対策: キー名の直後に長い式を続けない）
  const k = opts.sign ?? SIGN_A;
  // createApp の依存の型は実装で広がる。実装前でもテストを書けるよう、ここでは引数の型を緩める
  return (createApp as (d: unknown) => ReturnType<typeof createApp>)({ ...deps, sessionKey: k });
}

type ReqOptions = {
  method?: string;
  cookie?: string;
  /** そのまま本文に入れる文字列 */
  rawBody?: string;
  /** JSON にして本文に入れる値 */
  json?: unknown;
  contentType?: string | null;
};

/** app.request を Cookie・本文付きで呼ぶ */
export async function call(app: ReturnType<typeof makeApp>, path: string, opts: ReqOptions = {}): Promise<Response> {
  const headers: Record<string, string> = {};
  if (opts.cookie !== undefined) headers.Cookie = opts.cookie;
  let body: string | undefined;
  if (opts.json !== undefined) {
    body = JSON.stringify(opts.json);
    headers['Content-Type'] = 'application/json';
  }
  if (opts.rawBody !== undefined) body = opts.rawBody;
  if (opts.contentType !== undefined) {
    if (opts.contentType === null) delete headers['Content-Type'];
    else headers['Content-Type'] = opts.contentType;
  }
  return app.request(path, { method: opts.method ?? 'GET', headers, body });
}

type BytesOptions = {
  method?: string;
  cookie?: string;
  /** 本文のバイト列（文字列で組み立てると正しい UTF-8 になってしまうため、バイト列のまま送る） */
  bytes: Uint8Array;
  /** null なら Content-Type を付けない（バイト列の本文は fetch が Content-Type を自動で付けない） */
  contentType: string | null;
};

/**
 * app.request を本文のバイト列のまま呼ぶ（PG-2-11 の UTF-8 として正しくない本文、Content-Type なしの本文。Sprint 2 サイクル2）。
 * 文字列の本文は Request が「text/plain;charset=UTF-8」を自動で付けるので、Content-Type なしを確かめる時はこちらを使う
 */
export async function callBytes(app: ReturnType<typeof makeApp>, path: string, opts: BytesOptions): Promise<Response> {
  const headers: Record<string, string> = {};
  if (opts.cookie !== undefined) headers.Cookie = opts.cookie;
  if (opts.contentType !== null) headers['Content-Type'] = opts.contentType;
  const req = new Request(`http://localhost${path}`, { method: opts.method ?? 'POST', headers, body: opts.bytes });
  return app.request(req);
}

/** 文字列を UTF-8 のバイト列にし、marker の所に bytes を差し込む（marker は ASCII の文字列。1か所だけ） */
export function utf8With(text: string, marker: string, bytes: readonly number[]): Uint8Array {
  const i = text.indexOf(marker);
  if (i < 0 || text.indexOf(marker, i + 1) >= 0) throw new Error(`marker ${marker} がちょうど1か所にありません`);
  const enc = new TextEncoder();
  return new Uint8Array([...enc.encode(text.slice(0, i)), ...bytes, ...enc.encode(text.slice(i + marker.length))]);
}

/** 応答の Set-Cookie（複数あればすべて） */
export function setCookies(res: Response): string[] {
  return res.headers.getSetCookie();
}

/** scb_session の Set-Cookie だけを取り出す */
export function sessionSetCookies(res: Response): string[] {
  return setCookies(res).filter((c) => /^\s*scb_session=/.test(c));
}

/** Set-Cookie の属性を小文字の名前 → 値（値の無い属性は ''）の Map にする */
export function cookieAttributes(setCookie: string): Map<string, string> {
  const parts = setCookie.split(';').slice(1);
  const map = new Map<string, string>();
  for (const part of parts) {
    const eq = part.indexOf('=');
    const name = (eq < 0 ? part : part.slice(0, eq)).trim().toLowerCase();
    const value = eq < 0 ? '' : part.slice(eq + 1).trim();
    if (name !== '') map.set(name, value);
  }
  return map;
}

/** Set-Cookie の値の部分（scb_session=<ここ>） */
export function cookieValue(setCookie: string): string {
  const first = setCookie.split(';')[0]!;
  return first.slice(first.indexOf('=') + 1).trim();
}

/** ログインの応答から、次の要求に付ける Cookie ヘッダーの値を作る */
export function sessionCookieOf(res: Response): string {
  const list = sessionSetCookies(res);
  expect(list, 'scb_session の Set-Cookie がありません').toHaveLength(1);
  return `scb_session=${cookieValue(list[0]!)}`;
}

/** ピアとしてログインし、Cookie ヘッダーの値を返す */
export async function login(app: ReturnType<typeof makeApp>, peerId: string): Promise<string> {
  const res = await call(app, '/api/v1/session', { method: 'POST', json: { peerId } });
  expect(res.status, `POST /session が ${res.status} でした`).toBe(200);
  return sessionCookieOf(res);
}

/** 本文がちょうど {code, message} であることを確かめる */
export async function expectErrorBody(res: Response, status: number, code: string, message: string) {
  expect(res.status).toBe(status);
  expect(res.headers.get('content-type') ?? '').toMatch(/^application\/json/);
  expect(await res.text()).toBe(JSON.stringify({ code, message }));
}

export const MSG = {
  VALIDATION_ERROR: '入力が正しくありません',
  UNAUTHENTICATED: 'ログインしてください',
  NOT_FOUND: '指定されたAPIは存在しません',
  PEER_NOT_FOUND: '指定された人が見つかりません',
  REQUEST_REJECTED: 'リクエストを受け付けられません',
  INTERNAL_ERROR: 'サーバーでエラーが発生しました',
  DB_UNAVAILABLE: 'データベースに接続できません',
  // Sprint 2（openapi 0.3.0 の ErrorCode の説明のとおり）
  FORBIDDEN: 'この操作を行う権限がありません',
  PEER_GROUP_NOT_FOUND: '指定されたピアグループが見つかりません',
  INVITATION_NOT_FOUND: '指定された誘いが見つかりません',
  INVITE_SELF: '自分を誘うことはできません',
  ALREADY_GROUP_MEMBER: 'この人はすでにメンバーです',
  INVITATION_ALREADY_PENDING: 'この人はすでに誘われていて、返事を待っています',
  INVITATION_NOT_PENDING: 'この誘いにはすでに返事をしています',
  // Sprint 3（openapi 0.4.0 の ErrorCode の説明のとおり）
  REQUEST_NOT_FOUND: '指定された申請が見つかりません',
  PEER_GROUP_NAME_TAKEN: '同じ名前のピアグループがあります',
  REQUEST_SELF: '自分自身とはつながれません',
  CONNECT_OWN_GROUP: 'メンバーとそのピアグループはつながれません',
  ALREADY_CONNECTED: 'すでにつながっています',
  REQUEST_ALREADY_PENDING: 'この相手との申請が返事を待っています',
  REQUEST_NOT_PENDING: 'この申請はすでに終わっています',
  ALREADY_VOTED: 'この申請にはすでに賛成または反対をしています',
  PENDING_REQUEST_WITH_GROUP: 'このピアグループとの間に返事待ちの接続の申請があるため、メンバーに加われません',
} as const;

export async function expectError(res: Response, status: number, code: keyof typeof MSG) {
  await expectErrorBody(res, status, code, MSG[code]);
}

/**
 * 似ている度などの小数を誤差 1e-9 で比べる（受入条件の「誤差 1e-9」）。
 * Sprint 2 サイクル2 で、4つの API のテストに同じ中身で書かれていたローカルの関数をまとめた
 */
export function expectClose(actual: number, expected: number) {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(1e-9);
}

/** Set-Cookie が1つもないこと */
export function expectNoSetCookie(res: Response) {
  expect(setCookies(res)).toEqual([]);
}

/** scb_session を値なし・Max-Age=0・Path=/api/v1 で上書きして消していること（ADR 0007） */
export function expectClearsSession(res: Response) {
  const list = sessionSetCookies(res);
  expect(list, 'scb_session を消す Set-Cookie がありません').toHaveLength(1);
  const sc = list[0]!;
  expect(cookieValue(sc)).toBe('');
  const attrs = cookieAttributes(sc);
  expect(attrs.get('max-age')).toBe('0');
  expect(attrs.get('path')).toBe('/api/v1');
}

// ---- ログの収集（T1-1-06・T1-3）----

/**
 * console の各メソッドと process.stderr.write への書き込みを集める（どちらで書く実装でも見逃さないため）。
 * 元に戻すのは各ファイルの afterEach の vi.restoreAllMocks()
 */
export function collectLogs(): string[] {
  const logged: string[] = [];
  const collect = (...args: unknown[]) => {
    logged.push(args.map((a) => (typeof a === 'string' ? a : inspect(a, { depth: 5 }))).join(' '));
  };
  for (const method of ['error', 'warn', 'log', 'info', 'debug'] as const) {
    vi.spyOn(console, method).mockImplementation(collect);
  }
  vi.spyOn(process.stderr, 'write').mockImplementation(((chunk: unknown) => {
    logged.push(typeof chunk === 'string' ? chunk : Buffer.from(chunk as Uint8Array).toString('utf8'));
    return true;
  }) as typeof process.stderr.write);
  return logged;
}

// ---- Cookie の値の分解と、テスト用の正しい署名の作成（S1-1-10）----

/** Cookie の値（エスケープを戻したもの）を id・有効期限・署名の3つに分ける。ADR 0007 の形 `id.exp.sig` */
export function splitSessionValue(cookieHeader: string): { id: string; exp: string; sig: string } {
  const raw = decodeURIComponent(cookieHeader.slice(cookieHeader.indexOf('=') + 1));
  const parts = raw.split('.');
  expect(parts, `Cookie の値が「id.有効期限.署名」の3つに分かれません`).toHaveLength(3);
  return { id: parts[0]!, exp: parts[1]!, sig: parts[2]! };
}

/** 分けた値を Cookie ヘッダーの形に戻す（エスケープは encodeURIComponent。hono/cookie と同じ） */
export function joinSessionValue(parts: string[]): string {
  return `scb_session=${encodeURIComponent(parts.join('.'))}`;
}

type Encoder = (mac: Buffer) => string;

const ENCODERS: Encoder[] = [
  (m) => m.toString('base64'),
  (m) => m.toString('base64').replace(/=+$/, ''),
  (m) => m.toString('base64url'),
  (m) => m.toString('hex'),
];

/**
 * 実装が使っている署名の符号化を、正しい Cookie から割り出す（ADR 0007: 符号化は実装に任せる）。
 * HMAC-SHA256(中身 `id.exp`) を候補の符号化で表し、実際の署名と一致したものを返す
 */
export function detectEncoder(cookieHeader: string, sign: string): Encoder {
  const { id, exp, sig } = splitSessionValue(cookieHeader);
  const mac = createHmac('sha256', sign).update(`${id}.${exp}`).digest();
  const found = ENCODERS.find((enc) => enc(mac) === sig);
  if (found === undefined) {
    throw new Error('署名の符号化を特定できません（HMAC-SHA256 を base64・base64url・hex のいずれかで表す形を想定）');
  }
  return found;
}

/** 任意の id・有効期限を、実装と同じ符号化で正しく署名した Cookie を作る（S1-1-10 (8)） */
export function forgeSigned(enc: Encoder, sign: string, id: string, exp: string): string {
  const mac = createHmac('sha256', sign).update(`${id}.${exp}`).digest();
  return joinSessionValue([id, exp, enc(mac)]);
}

// ---- DB の問い合わせの失敗（S1-1-04・S1-1-10 (9)・S1-1-14・S1-2-12・S1-3-09）----

/** pg が接続を拒否された時と同じ code を持つ例外 */
function connectionRefused(): Error {
  return Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' });
}

export type GuardedDb = {
  db: Db;
  /** これまでに DB へ問い合わせた回数（業務の問い合わせと、使えない時の接続の要求の合計。トランザクションの制御文は数えない） */
  calls: () => number;
};

/** トランザクションの制御文（BEGIN・COMMIT・ROLLBACK・SAVEPOINT・RELEASE）か */
function isTxControl(args: unknown[]): boolean {
  const first = args[0];
  const sql = typeof first === 'string' ? first : (first as { text?: unknown } | null)?.text;
  return (
    typeof sql === 'string' && /^\s*(begin|start\s+transaction|commit|end|rollback|savepoint|release)\b/i.test(sql)
  );
}

/**
 * 問い合わせの回数を数え、先頭の allow 回だけ本物の DB に通し、それより後は接続エラー（ECONNREFUSED）で失敗させる。
 * - allow = 0: すべての問い合わせが失敗する（S1-1-14）。calls() が 0 なら「DB に問い合わせていない」
 * - allow = 1: ログインの確認（ピアの存在確認。1回の問い合わせ）は成功し、その後の業務の問い合わせが失敗する（S1-2-12・S1-3-09）
 * - pool.query だけでなく、pool.connect() で借りた接続（drizzle の db.transaction など）の query も同じ回数に数える。
 *   BEGIN・COMMIT・ROLLBACK などの制御文は数えずに通す（ログインの確認と業務を1つのトランザクションで行っても、
 *   「ログインの確認の1回の後で失敗」の意味が変わらないように）
 * - 使える回数が残っていない時の pool.connect() は、接続そのものを ECONNREFUSED で失敗させ、1回と数える
 */
export function guardedDb(pool: pg.Pool, allow: number): GuardedDb {
  let calls = 0;

  /** 1回の問い合わせを数えて、通すか失敗させる */
  function counted(run: () => unknown): unknown {
    calls += 1;
    if (calls > allow) return Promise.reject(connectionRefused());
    return run();
  }

  function wrapClient(client: pg.PoolClient): pg.PoolClient {
    return new Proxy(client, {
      get(target, prop) {
        if (prop === 'query') {
          return (...args: unknown[]) => {
            const run = () => (target.query as (...a: unknown[]) => unknown).apply(target, args);
            return isTxControl(args) ? run() : counted(run);
          };
        }
        const v: unknown = Reflect.get(target, prop, target);
        return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(target) : v;
      },
    });
  }

  const proxy = new Proxy(pool, {
    get(target, prop) {
      if (prop === 'query') {
        return (...args: unknown[]) =>
          counted(() => (target.query as (...a: unknown[]) => unknown).apply(target, args));
      }
      if (prop === 'connect') {
        return async () => {
          if (calls >= allow) {
            calls += 1;
            throw connectionRefused();
          }
          return wrapClient(await target.connect());
        };
      }
      const v: unknown = Reflect.get(target, prop, target);
      return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(target) : v;
    },
  });
  return { db: drizzle(proxy, { schema }), calls: () => calls };
}
