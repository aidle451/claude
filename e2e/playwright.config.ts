// E2E（Playwright）の設定（ADR 0012）。compose の e2e サービスの中で `docker compose run --rm e2e` で流す。
// 開発 DB `scb` をテストごとにシードで入れ直すので、PC とスマホの2つのプロジェクトは直列に流す（workers 1）
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  // 手で使う確かめ用のスクリプトは対象にしない（ADR 0012 の 4）
  testIgnore: ['manual/**'],
  workers: 1,
  fullyParallel: false,
  // 不安定さを隠さないため再試行しない（ADR 0012 の 4）
  retries: 0,
  // html の報告は自動で開かない（失敗の時に報告のサーバーを立てて待ち、run が終わらなくなるため。ADR 0012 の 4）
  reporter: [['list'], ['html', { open: 'never' }]],
  // 各テストの時間の上限はテストの中で決める（test.setTimeout）。Vite の開発サーバーの初回の変換を見込んで、確かめの待ちは長めにする
  expect: { timeout: 15_000 },
  // 全体の後にもう一度シードを入れ直し、開発 DB をシードの直後の状態で残す（ADR 0012 の 3）
  globalTeardown: './support/global-teardown.ts',
  use: {
    // compose の中の画面（Vite）。API は同じオリジンの /api/v1 を Vite が中継する（ADR 0012 の 2）
    baseURL: 'http://web:5173',
    // 失敗した時だけトレースと写しを残す（トレースには Cookie が入るので、コミットせず、AI は開かない。ADR 0012 の 6）
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    browserName: 'chromium',
  },
  projects: [
    {
      name: 'pc',
      use: { browserName: 'chromium', viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 },
    },
    {
      name: 'sp',
      use: {
        browserName: 'chromium',
        viewport: { width: 375, height: 812 },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
});
