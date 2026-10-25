import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  test: {
    // 画面のテストは DOM が必要なため jsdom で動かす
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
  },
});
