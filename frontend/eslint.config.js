import js from '@eslint/js';
import prettierConfig from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      'dist/**',
      'node_modules/**',
      'coverage/**',
      'test-results/**',
      'playwright-report/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx,mjs,js}'],
    languageOptions: {
      ecmaVersion: 2022,
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
    plugins: {
      'react-hooks': reactHooks,
    },
    rules: {
      ...reactHooks.configs.flat.recommended.rules,
      'no-restricted-syntax': [
        'error',
        {
          selector: 'JSXAttribute[name.name="dangerouslySetInnerHTML"]',
          message: 'dangerouslySetInnerHTML é proibido no Tomo (AGENTS.md regra 3, SPEC §6.9).',
        },
      ],
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/services/httpTransport.ts', 'src/**/__tests__/**', 'src/**/*.test.{ts,tsx}'],
    rules: {
      'no-restricted-globals': [
        'error',
        {
          name: 'fetch',
          message:
            'Use services/api.ts → BackendTransport em vez de fetch direto (AGENTS.md regra 4).',
        },
        {
          name: 'EventSource',
          message:
            'Use services/events.ts → BackendTransport em vez de EventSource direto (AGENTS.md regra 4).',
        },
        {
          name: 'XMLHttpRequest',
          message:
            'Use services/api.ts → BackendTransport em vez de XMLHttpRequest (AGENTS.md regra 4).',
        },
      ],
    },
  },
  prettierConfig,
);
