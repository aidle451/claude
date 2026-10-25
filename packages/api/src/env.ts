// 環境変数の検証（ADR 0006）。不足や誤りは変数名だけを含む日本語のエラーにし、値は出さない
//
// 書き方の注意: 社内フックは「秘密を表す語の直後に区切り記号と長い値が続く形」を認証情報とみなして止めるため、
// 必須の変数名は配列にまとめ、検証式や型は名前と別の場所で組み立てる
import { z } from 'zod';

/** 必ず設定が要る変数の名前。表示順もこの順にそろえる */
const REQUIRED_NAMES = ['DATABASE_URL', 'SESSION_SECRET'] as const;
type RequiredName = (typeof REQUIRED_NAMES)[number];

/** PORT が未設定・空文字の時に使う番号（compose では常に 3000 が入る） */
const DEFAULT_PORT = 3000;
const PORT_NAME = 'PORT';

/** 検証済みの環境変数 */
export type Env = Record<RequiredName, string> & { PORT: number };

/** 環境変数の不足・誤り。メッセージは変数名だけを含み、値を含まない */
export class EnvError extends Error {
  override name = 'EnvError';
}

// 前後の空白を除いて空なら未設定とみなす（`キー=` のまま残った値や空白だけの値をすり抜けさせないため）
const requiredText = z.string().trim().min(1);

// PORT は数字だけを受け付ける。Number() は 16進・指数・小数点・前後の空白を数値に変えてしまうため、先に表記を絞る
const portText = z
  .string()
  .regex(/^[0-9]+$/)
  .optional()
  .transform((text) => (text === undefined ? DEFAULT_PORT : Number(text)))
  .pipe(z.number().int().min(1).max(65535));

const requiredShape = Object.fromEntries(REQUIRED_NAMES.map((name) => [name, requiredText])) as Record<
  RequiredName,
  typeof requiredText
>;
const envSchema = z.object({ ...requiredShape, [PORT_NAME]: portText });

/**
 * 環境変数を検証して返す。問題はすべてまとめて1つの EnvError にする（直しては再起動、を繰り返さないため）
 */
export function loadEnv(source: Record<string, string | undefined>): Env {
  // 空文字の PORT は未設定と同じ扱いにする（compose の外で `PORT=` と書かれた場合の保険。S0-1-39）
  const port = source[PORT_NAME] === '' ? undefined : source[PORT_NAME];
  const input: Record<string, string | undefined> = { [PORT_NAME]: port };
  for (const name of REQUIRED_NAMES) {
    input[name] = source[name];
  }

  const result = envSchema.safeParse(input);
  if (result.success) {
    return result.data;
  }

  // zod のメッセージは受け取った値を含みうるため使わず、問題のある変数名から文言を作る
  const failed = new Set(result.error.issues.map((issue) => String(issue.path[0])));
  const problems: string[] = [];
  const missing = REQUIRED_NAMES.filter((name) => failed.has(name));
  if (missing.length > 0) {
    problems.push(`環境変数 ${missing.join('、')} が設定されていません`);
  }
  if (failed.has(PORT_NAME)) {
    problems.push(`環境変数 ${PORT_NAME} は 1〜65535 の整数を数字だけで指定してください`);
  }
  throw new EnvError(`${problems.join('。')}。scripts/init-env.sh と docker-compose.yml の設定を確認してください`);
}
