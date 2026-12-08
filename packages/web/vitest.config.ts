import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  test: {
    // 画面のテストは DOM が必要なため jsdom で動かす
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    // 1つのテストの時間の上限（既定の 5 秒から上げる。Sprint 7 T7-3）。
    // 全件を流すと 105 ファイルが CPU を取り合い、通常の負荷でもいちばん長いテストは 3.4〜4.7 秒かかる（単独なら 0.1 秒ほどのテストもある）。
    // 負荷の高い時は全件の時間が約 2.2倍に延び（Sprint 6 C3: 57.7 秒 → 124 秒）、5 秒を超えて時間切れで落ちていた（Sprint 7 の測りでも 5.2 秒）。
    // 値は、通常の負荷でのいちばん長いテスト（4.7 秒）の 3倍以上で、止まったテストを見つけられるよう 20 秒以下にした
    // （受入条件 T7-3-02。時間の記録は docs/sprints/reports/sprint-7-C1-test.md）
    testTimeout: 15_000,
  },
});
