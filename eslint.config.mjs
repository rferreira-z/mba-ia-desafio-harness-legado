// Lint de api/ e web/ (G2) e regras de código do Balcão (G5, G11, G13).
// Nada de api/src/ ou web/src/ fica de fora; as únicas exceções são as que definem a regra
// (config/ na G5 e na G11, web/src/api/client.ts na G13).
import js from '@eslint/js'
import tseslint from 'typescript-eslint'
import balcao from './harness/eslint-plugin-balcao.mjs'

const TS = '**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}'

export default tseslint.config(
  { ignores: ['**/node_modules/**', '**/dist/**'] },
  {
    // Comentários eslint-disable não têm efeito (e viram aviso, que reprova o gate).
    linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: 'error' },
  },
  {
    files: [`api/${TS}`, `web/${TS}`],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    plugins: { balcao },
    rules: {
      'no-undef': 'off',
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { args: 'after-used', argsIgnorePattern: '^_', caughtErrors: 'all', ignoreRestSiblings: false }],
      '@typescript-eslint/no-unused-expressions': 'error',
      '@typescript-eslint/ban-ts-comment': [
        'error',
        { 'ts-ignore': true, 'ts-nocheck': true, 'ts-expect-error': true, 'ts-check': false },
      ],
    },
  },
  {
    files: [`api/src/${TS}`],
    ignores: [`api/src/config/**`],
    rules: { 'balcao/env-so-no-config': 'error', 'balcao/sem-endereco-fixo': 'error' },
  },
  {
    files: [`web/src/${TS}`],
    ignores: [`web/src/config/**`],
    rules: { 'balcao/env-so-no-config': 'error', 'balcao/sem-endereco-fixo': 'error' },
  },
  {
    files: [`web/src/${TS}`],
    ignores: ['web/src/api/client.ts'],
    rules: { 'balcao/http-so-no-cliente': 'error' },
  },
)
