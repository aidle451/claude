// ESLint の設定（flat config）。各パッケージの `npm run lint`（eslint src --max-warnings 0）から使う
import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default defineConfig([
  // openapi.d.ts は spec/openapi.yaml からの生成物で、手で直さないため対象外にする（ADR 0001）
  globalIgnores(['**/node_modules/', '**/dist/', '**/coverage/', 'packages/shared/src/openapi.d.ts']),
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    files: ['packages/api/**/*.ts', 'packages/shared/**/*.ts'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['packages/web/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    extends: [reactHooks.configs.flat.recommended],
  },
  {
    rules: {
      // 先頭が _ の引数・変数は「使わないことを明示したもの」として許す（it.each の未使用の見出しなど）
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
      ],
    },
  },
]);
