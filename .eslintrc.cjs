/* ESLint 8 config: the standard Vite + React setup, plus Node rules for the Electron main
   process, scripts and tests. Run with `npm run lint`. */
module.exports = {
  root: true,
  env: { browser: true, es2022: true },
  parserOptions: { ecmaVersion: 'latest', sourceType: 'module', ecmaFeatures: { jsx: true } },
  settings: { react: { version: '18.2' } },
  extends: [
    'eslint:recommended',
    'plugin:react/recommended',
    'plugin:react/jsx-runtime',
    'plugin:react-hooks/recommended',
  ],
  plugins: ['react-refresh'],
  ignorePatterns: ['dist', 'dist-electron', 'node_modules', 'release', 'licence-keys'],
  rules: {
    'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
    // let `const { a, ...rest } = obj` drop fields on purpose
    'no-unused-vars': ['error', { ignoreRestSiblings: true }],
  },
  overrides: [
    {
      // Electron main process, build scripts, tests: Node, not the browser
      files: ['electron/**/*.{js,cjs}', 'scripts/**/*.{js,mjs}', 'tests/**/*.js', '*.config.js', '.eslintrc.cjs'],
      env: { node: true, browser: false },
    },
    {
      files: ['**/*.cjs'],
      parserOptions: { sourceType: 'script' },
    },
  ],
};
