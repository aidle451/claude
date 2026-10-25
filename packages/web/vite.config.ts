import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// 開発サーバーの設定。テストの設定は vitest.config.ts に分けている
export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    // Windows のフォルダをコンテナにバインドマウントすると変更の通知が届かず、ホットリロードと
    // public への追加ファイルの配信が効かない。compose の web だけ WATCH_POLLING=true にしてポーリングで監視する
    watch: { usePolling: process.env.WATCH_POLLING === 'true', interval: 300 },
    // 画面と API を同じオリジンに見せるため、/api は compose 内の api サービスへ中継する（CORS を不要にする）
    proxy: {
      '/api': 'http://api:3000',
    },
  },
});
