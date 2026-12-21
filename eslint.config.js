import js from '@eslint/js'
import globals from 'globals'
import react from 'eslint-plugin-react'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['**/dist', '**/node_modules']),
  js.configs.recommended,
  {
    files: ['src/**/*.{js,jsx}'],
    extends: [
      reactHooks.configs['recommended-latest'],
      reactRefresh.configs.vite,
    ],
    plugins: { react },
    languageOptions: {
      globals: globals.browser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    rules: {
      // Reconhece componentes usados apenas em JSX, para o no-unused-vars não os ignorar
      'react/jsx-uses-vars': 'error',
    },
  },
  {
    files: ['server/**/*.js', '*.config.{js,cjs}', '**/*.test.js'],
    languageOptions: { globals: globals.node },
  },
])
