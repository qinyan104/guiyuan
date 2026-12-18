import js from '@eslint/js'
import tseslint from 'typescript-eslint'
import pluginVue from 'eslint-plugin-vue'
import globals from 'globals'

export default [
  js.configs.recommended,
  ...tseslint.configs.recommended,
  ...pluginVue.configs['flat/recommended'],
  {
    files: ['**/*.vue', '**/*.ts'],
    languageOptions: {
      parserOptions: {
        parser: tseslint.parser,
      },
      globals: {
        ...globals.browser,
      },
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/no-unused-vars': ['warn', {
        argsIgnorePattern: '^_',
        varsIgnorePattern: '^_',
        caughtErrorsIgnorePattern: '^_',
        ignoreRestSiblings: true,
      }],
      'vue/multi-word-component-names': 'off',
      'vue/max-attributes-per-line': 'off',
      'vue/singleline-html-element-content-newline': 'off',
      'vue/html-self-closing': 'off',
      'vue/attribute-hyphenation': ['warn', 'never'],
      'vue/no-mutating-props': 'warn',
      'no-useless-escape': 'warn',
      'no-useless-assignment': 'warn',
      'no-empty': 'warn',
      'preserve-caught-error': 'warn',
    },
  },
  {
    // 统一走 src/api/http.ts：禁止裸 fetch、直引 axios 或手写 resp.data.code !== 200
    // 历史回归：94c57dd（63 处手写 code 校验 + 裸 fetch 导致 /api/photos 静默 401）、e0e987c、e42d6af
    files: ['src/**/*.ts', 'src/**/*.vue'],
    ignores: ['src/api/http.ts', 'src/api/errorClassifier.ts', 'src/**/*.test.ts'],
    rules: {
      'no-restricted-globals': [
        'error',
        {
          name: 'fetch',
          message:
            'Use http or fetchBinaryResource() from src/api/http.ts instead of raw fetch() so auth headers, 401 refresh, timeout, and error classification apply.',
        },
      ],
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'axios',
              message:
                'Import http, fetchBinaryResource, or unwrapApiResponse from src/api/http.ts instead of importing axios directly.',
            },
          ],
        },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector:
            "BinaryExpression[operator=/^[!=]==?$/][left.type='MemberExpression'][left.property.name='code'][left.object.type='MemberExpression'][left.object.property.name='data'][right.value=200]",
          message:
            'Use unwrapApiResponse() or unwrapApiEnvelope() from src/api/http.ts instead of manually checking resp.data.code ===/!== 200.',
        },
      ],
    },
  },
  {
    // 测试不得污染全局 URL 构造函数（见 src/test-utils/objectUrl.ts）
    files: ['src/**/*.test.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            "CallExpression[callee.type='MemberExpression'][callee.object.name='Object'][callee.property.name='assign'][arguments.0.name='URL']",
          message:
            'Use stubObjectUrl() from src/test-utils/objectUrl.ts instead of mutating global URL with Object.assign(URL, ...).',
        },
      ],
    },
  },
  {
    // Node 脚本（设计系统校验、组件画廊提取/审计等）使用 Node 全局变量；
    // 审计脚本里的 page.evaluate 回调实际在浏览器里执行，因此也需要 browser 全局。
    files: ['scripts/**/*.mjs', 'scripts/**/*.js', 'gallery/scripts/**/*.mjs'],
    languageOptions: {
      globals: {
        ...globals.node,
        ...globals.browser,
      },
    },
  },
  {
    ignores: ['dist/**', 'gallery/dist/**', 'gallery/audit/**', 'node_modules/**', 'e2e/**', 'coverage/**', '.stryker-tmp/**'],
  },
]
