import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
    },
  },

  // The simulation engine must stay pure and deterministic (see docs/decisions.md, D2 & D3).
  // These rules turn accidental violations into lint errors instead of subtle bugs.
  {
    files: ['src/sim/**/*.ts'],
    rules: {
      // Non-determinism: randomness must come from the seeded RNG, time from the tick counter.
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: 'Use the seeded RNG from src/sim instead.' },
        { object: 'Date', property: 'now', message: 'Simulation time is the tick counter, not the wall clock.' },
        { object: 'performance', property: 'now', message: 'Simulation time is the tick counter, not the wall clock.' },
      ],
      'no-restricted-syntax': [
        'error',
        { selector: "NewExpression[callee.name='Date']", message: 'Simulation time is the tick counter, not the wall clock.' },
      ],
      // No environment: the engine must run the same in a Worker, a test, or Node.
      'no-restricted-globals': [
        'error',
        { name: 'window', message: 'src/sim must not touch the browser environment.' },
        { name: 'document', message: 'src/sim must not touch the browser environment.' },
        { name: 'self', message: 'src/sim must not know it runs in a Worker.' },
      ],
      // Dependency direction: ui -> render -> sim, never the other way round.
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['react', 'react-dom', 'react/*', 'react-dom/*'], message: 'src/sim must not depend on React.' },
            { group: ['**/render/**', '**/ui/**'], message: 'src/sim must not depend on outer layers.' },
            { group: ['**/worker/**'], message: 'src/sim must not know it runs in a Worker.' },
          ],
        },
      ],
    },
  },

  // The worker layer runs the engine off the main thread: it may use sim, but not the page's code.
  {
    files: ['src/worker/**/*.ts'],
    rules: {
      'no-restricted-globals': [
        'error',
        { name: 'window', message: 'A Worker has no window.' },
        { name: 'document', message: 'A Worker has no DOM.' },
      ],
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['react', 'react-dom', 'react/*', 'react-dom/*'], message: 'The worker must not depend on React.' },
            { group: ['**/render/**', '**/ui/**'], message: 'The worker must not depend on the page (render, ui).' },
          ],
        },
      ],
    },
  },
])
