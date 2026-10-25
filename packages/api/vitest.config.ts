import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    // テスト用 DB（scb_test）へのマイグレーション適用は全テストの前に1回だけ行う（ADR 0004）
    globalSetup: ['./src/test/global-setup.ts'],
    // Vitest 5.0.5 はモジュールのファイルキャッシュを使うと globalSetup のコードを文字列でなく Buffer で読み込み、
    // そこで投げた例外のスタックを Vite が変換する時点で落ちる（code.charCodeAt is not a function）。
    // その結果、テスト用 DB の設定誤り（TEST_DATABASE_URL）などの日本語の案内が表示されなくなるため無効にする
    fsModuleCache: false,
    // scb_test は1つだけなので、reset やシードの TRUNCATE が他のファイルの途中に入らないよう直列で実行する（ADR 0004）
    fileParallelism: false,
  },
});
