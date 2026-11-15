// 開発 DB `scb` へシードを入れ直す（ADR 0012 の 3・docs/design/data-model.md §4.6）。
// e2e のコンテナの中から、api と同じ方法（npm run db:seed -w @scb/api）で入れる。接続の値は compose が環境変数で渡すので、
// ここでは何も読まず・書かず・表示しない（ADR 0006）。シードは1つのトランザクションで業務の表を空にしてから入れるので、何度入れても同じ内容・同じ id
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/** リポジトリの根（e2e のコンテナでは /app。このファイルの場所から求める。ルートの package.json は type: module なので __dirname は使わない） */
const ROOT = fileURLToPath(new URL('../..', import.meta.url));

export function reseed(): void {
  try {
    execFileSync('npm', ['run', 'db:seed', '-w', '@scb/api'], { cwd: ROOT, stdio: 'pipe', env: process.env });
  } catch (error) {
    // 出力に接続の値は含まれない（シードの CLI は件数だけを出す）が、念のため終了コードと標準エラーの最後の行だけを出す
    const e = error as { status?: number; stderr?: Buffer };
    const last = (e.stderr?.toString() ?? '').trim().split('\n').at(-1) ?? '';
    throw new Error(`シードの入れ直しに失敗しました（終了コード ${e.status ?? '不明'}）: ${last}`);
  }
}
