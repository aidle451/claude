import react from '@vitejs/plugin-react';
import { Agent } from 'node:http';
import { defineConfig } from 'vite';
// 中継の名前解決（api が無い時にすぐ失敗にする。T3-3。テストできるよう src に置いた）。
// 拡張子まで書く: Vite が将来の既定にする設定の読み込み方（configLoader: 'native'。Node が設定のファイルをそのまま読む）は
// 拡張子の無い相対の読み込みを解決できず、今の Vite が起動のたびに警告を出すため（Sprint 3 総合レビュー B7・T7-9-04）。
// 型チェックで .ts の拡張子を許す設定は packages/web/tsconfig.json の allowImportingTsExtensions（web だけに効かせる。noEmit なので出力には関わらない）
import { lookupWithoutThreadPool } from './src/dev-proxy/lookup.ts';

// 開発サーバーの設定。テストの設定は vitest.config.ts に分けている
export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    // E2E のコンテナ（compose の e2e サービス）から http://web:5173 で開くため、ホスト名 web だけを許す
    // （ほかのホスト名は既定どおり断る。ポートはホストの 127.0.0.1 にだけ公開したまま。ADR 0012 の 2・ADR 0006）
    allowedHosts: ['web'],
    // Windows のフォルダをコンテナにバインドマウントすると変更の通知が届かず、ホットリロードと
    // public への追加ファイルの配信が効かない。compose の web だけ WATCH_POLLING=true にしてポーリングで監視する。
    // バインドマウントの stat は1件 20〜35ms かかるため、開発サーバーが読まないテストのファイルは監視から外し、
    // 間隔を 1 秒にしてスレッドプールを埋めないようにする（画面に出るまでの遅れは最大1秒程度）
    watch: {
      usePolling: process.env.WATCH_POLLING === 'true',
      interval: 1000,
      binaryInterval: 1000,
      ignored: ['**/*.test.ts', '**/*.test.tsx', '**/src/test/**'],
    },
    // 画面と API を同じオリジンに見せるため、/api は compose 内の api サービスへ中継する（CORS を不要にする）。
    // 接続を使い回し（keepAlive）、名前解決もスレッドプールを使わない形にして、中継の上乗せを数 ms に抑える
    proxy: {
      '/api': {
        target: 'http://api:3000',
        agent: new Agent({ keepAlive: true, lookup: lookupWithoutThreadPool }),
      },
    },
  },
});
