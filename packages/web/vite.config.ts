import react from '@vitejs/plugin-react';
import { lookup as systemLookup, resolve4, type LookupAddress, type LookupOptions } from 'node:dns';
import { Agent } from 'node:http';
import { defineConfig } from 'vite';

type LookupCallback = (err: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void;

// 中継先（api）の名前を、Node のスレッドプールを使わない DNS 問い合わせ（resolve4）で引く。
// 既定の名前解決（OS の getaddrinfo）はスレッドプールで動くため、Windows のバインドマウントで
// ポーリングの stat が詰まると名前解決が待たされ、中継が1件ごとに 0.3〜1秒遅れた（Sprint 2 C3 動作確認 要修正1）。
// compose 内の DNS で引けない名前（localhost 等）は従来の名前解決に任せる
function lookupWithoutThreadPool(hostname: string, options: LookupOptions, callback: LookupCallback): void {
  resolve4(hostname, (err, addresses) => {
    if (err || addresses.length === 0) {
      systemLookup(hostname, options, callback);
      return;
    }
    if (options.all) {
      callback(
        null,
        addresses.map((address) => ({ address, family: 4 })),
      );
      return;
    }
    callback(null, addresses[0], 4);
  });
}

// 開発サーバーの設定。テストの設定は vitest.config.ts に分けている
export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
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
