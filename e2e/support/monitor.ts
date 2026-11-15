// 監視（ADR 0012 の 7。受入条件 S4-2-03）: 流れの間に、ブラウザのコンソールのエラー・ページの例外・失敗した要求・/api/v1 の 5xx が
// 1つでもあれば失敗にする。4xx は、テストが一覧で許したもの（例 ログインの前の GET /me の 401）だけを許し、その応答について
// ブラウザがコンソールに出す読み込みの失敗の行（「Failed to load resource: the server responded with a status of 401 …」）も、
// 許した応答の数までだけ許す。記録には URL の道（パス）・メソッド・状態の番号だけを残し、Cookie やヘッダーの値は残さない（ADR 0012 の 6）
import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';

/** 許す 4xx の応答。path は /api/v1 から後の道（クエリを除く）に当てる正規表現 */
export type AllowedResponse = { method: string; path: RegExp; status: number; why: string };

/** デモの流れで期待する 4xx（S4-2-03 の「許す要求はテストの中に一覧で書く」） */
export const DEMO_ALLOWED: AllowedResponse[] = [
  { method: 'GET', path: /^\/me$/, status: 401, why: 'ログインの前・ログアウトの後のログインの確かめ（ADR 0007）' },
];

type Monitor = {
  /** ここまでに集めた問題がないことを確かめる（テストの最後と、区切りごとに呼ぶ） */
  expectClean: (where: string) => void;
};

function apiPath(url: string): string | null {
  const u = new URL(url);
  const i = u.pathname.indexOf('/api/v1');
  return i < 0 ? null : u.pathname.slice(i + '/api/v1'.length);
}

export function watch(page: Page, allowed: AllowedResponse[] = DEMO_ALLOWED): Monitor {
  const problems: string[] = [];
  const consoleErrors: string[] = [];
  let allowedHits = 0;

  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (error) => {
    problems.push(`ページの例外: ${error.message}`);
  });
  page.on('requestfailed', (request) => {
    const path = apiPath(request.url()) ?? new URL(request.url()).pathname;
    problems.push(`失敗した要求: ${request.method()} ${path}（${request.failure()?.errorText ?? '理由不明'}）`);
  });
  page.on('response', (response) => {
    const path = apiPath(response.url());
    if (path === null) {
      // 画面の資源（Vite）の 4xx・5xx も問題にする
      if (response.status() >= 400) problems.push(`資源の ${response.status()}: ${new URL(response.url()).pathname}`);
      return;
    }
    const status = response.status();
    const method = response.request().method();
    if (status >= 500) {
      problems.push(`API の ${status}: ${method} ${path}`);
    } else if (status >= 400) {
      const ok = allowed.some((a) => a.method === method && a.status === status && a.path.test(path));
      if (ok) allowedHits += 1;
      else problems.push(`期待していない API の ${status}: ${method} ${path}`);
    }
  });

  return {
    expectClean(where: string) {
      // 許した応答の数までは、ブラウザの読み込みの失敗の行を許す
      const loadFailures = consoleErrors.filter((t) =>
        /^Failed to load resource: the server responded with a status of 4\d\d/.test(t),
      );
      const others = consoleErrors.filter((t) => !loadFailures.includes(t));
      const extra = loadFailures.length > allowedHits ? loadFailures.slice(allowedHits) : [];
      const all = [
        ...problems,
        ...others.map((t) => `コンソールのエラー: ${t}`),
        ...extra.map((t) => `コンソール: ${t}`),
      ];
      expect(all, `${where}: 監視で問題が見つかりました`).toEqual([]);
    },
  };
}
