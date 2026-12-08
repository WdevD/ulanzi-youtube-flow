/*
 * Minimal flat ESLint config. No plugins are required, so CI can run
 * it with a temporary ESLint install (`npm install --no-save eslint`).
 */

export default [
  {
    files: [
      "com.ulanzi.YouTubeFlow.ulanziPlugin/plugin/**/*.js",
      "tests/**/*.js",
      "tests/**/*.mjs",
      "scripts/**/*.js",
      "scripts/**/*.mjs",
      "com.ulanzi.YouTubeFlow.ulanziPlugin/property-inspector/youtube/*.js"
    ],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      globals: {
        $UD: "readonly",
        AbortController: "readonly",
        Buffer: "readonly",
        Event: "readonly",
        FileReader: "readonly",
        Image: "readonly",
        MutationObserver: "readonly",
        RadioNodeList: "readonly",
        URL: "readonly",
        clearInterval: "readonly",
        clearTimeout: "readonly",
        console: "readonly",
        document: "readonly",
        fetch: "readonly",
        localStorage: "readonly",
        navigator: "readonly",
        process: "readonly",
        setInterval: "readonly",
        setTimeout: "readonly",
        window: "readonly"
      }
    },
    rules: {
      "no-undef": "error",
      "no-redeclare": "error",
      "no-dupe-keys": "error",
      "no-unreachable": "error",
      "no-fallthrough": "error",
      "no-constant-condition": ["error", { checkLoops: false }],
      "no-debugger": "error",
      "no-unused-vars": [
        "warn",
        {
          args: "none",
          caughtErrors: "none",
          ignoreRestSiblings: true
        }
      ],
      eqeqeq: ["warn", "smart"]
    }
  },
  {
    ignores: [
      "**/node_modules/**",
      "dist/**",
      "com.ulanzi.YouTubeFlow.ulanziPlugin/libs/**",
      "**/*.min.js"
    ]
  }
];
