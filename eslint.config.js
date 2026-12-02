// eslint.config.js
// Regras do Expo (React, React Native, hooks, TypeScript) + eslint-config-prettier,
// que desliga as regras de formatação — formatar é trabalho do Prettier.
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const prettierConfig = require('eslint-config-prettier');

module.exports = defineConfig([
  expoConfig,
  prettierConfig,
  {
    // Regras do React Compiler, que entraram no recomendado do
    // eslint-plugin-react-hooks com a SDK 58. O app não usa o compilador, e
    // elas apontam padrões usados de propósito (ex.: callback de prop guardado
    // em ref, ver CLAUDE.md). Adotá-las é um item à parte do docs/roadmap.md.
    // `rules-of-hooks` e `exhaustive-deps` continuam valendo.
    rules: {
      'react-hooks/immutability': 'off',
      'react-hooks/refs': 'off',
      'react-hooks/set-state-in-effect': 'off',
      'react-hooks/purity': 'off',
      'react-hooks/preserve-manual-memoization': 'off',
    },
  },
  {
    ignores: [
      'android/**',
      'ios/**',
      'dist/**',
      '.expo/**',
      'node_modules/**',
      // Deno (Edge Functions): outro ambiente, fora do lint do app.
      'supabase/functions/**',
      // Gerado pelo `supabase gen types`.
      'types/supabase.ts',
    ],
  },
]);
