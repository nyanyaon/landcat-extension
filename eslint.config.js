import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  {ignores: ['dist', 'node_modules', 'test-results', 'playwright-report', 'extension-env.d.ts']},
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: {globals: {...globals.browser, chrome: 'readonly', browser: 'readonly'}},
    plugins: {'react-hooks': reactHooks},
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      // Executor code is serialized into pages and must use `new Function`.
      'no-new-func': 'off',
      '@typescript-eslint/no-unused-vars': ['error', {argsIgnorePattern: '^_', varsIgnorePattern: '^_'}]
    }
  },
  {
    files: ['tests/**/*.ts', 'tools/**/*.mjs', '*.config.{ts,js}'],
    languageOptions: {globals: {...globals.node, ...globals.browser, chrome: 'readonly'}},
    rules: {'@typescript-eslint/no-explicit-any': 'off'}
  }
)
