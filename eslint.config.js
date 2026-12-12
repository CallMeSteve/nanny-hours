// rehearsal
// Lint rules for the harness (spec v0.3.1): Q1, Q2, V3.
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';

const PURE_LOGIC = ['src/core/**/*.ts'];
const TESTS = ['tests/**/*.ts'];

// Q2: a catch block must rethrow, return err(...), or stop the process
// with process.exit(...). An empty catch, or a catch that returns a
// default value, fails.
const typedCatch = {
  selector:
    "CatchClause:not(:has(ThrowStatement)):not(:has(ReturnStatement > CallExpression[callee.name='err'])):not(:has(CallExpression[callee.object.name='process'][callee.property.name='exit']))",
  message: 'Rule Q2: a catch block must rethrow or return err(...). No silent default.',
};

export default tseslint.config(
  {
    ignores: [
      'node_modules/',
      'coverage/',
      'reports/',
      '.stryker-tmp/',
      '.harness/core/self-test/cases/',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    languageOptions: { globals: { ...globals.node } },
    rules: {
      'no-empty': ['error', { allowEmptyCatch: false }],
      'no-restricted-syntax': ['error', typedCatch],
    },
  },
  {
    // Q1: pure logic has no I/O, network, clock, randomness, storage,
    // or exception handlers.
    files: PURE_LOGIC,
    languageOptions: { globals: {} },
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex:
                '^(node:|fs|path|os|http|https|net|tls|dgram|dns|child_process|worker_threads|crypto|stream|zlib|readline|process|timers|perf_hooks|cluster|vm)(/|$)',
              message: 'Rule Q1: no I/O, network, clock, or randomness in pure logic.',
            },
            {
              regex: '^(?!\\.{1,2}/)',
              message: 'Rule Q1: pure logic imports only relative modules.',
            },
          ],
        },
      ],
      'no-restricted-globals': [
        'error',
        ...[
          'fetch',
          'XMLHttpRequest',
          'WebSocket',
          'process',
          'require',
          'setTimeout',
          'setInterval',
          'setImmediate',
          'queueMicrotask',
          'performance',
          'crypto',
          'localStorage',
          'sessionStorage',
          'indexedDB',
          'console',
        ].map((name) => ({ name, message: `Rule Q1: ${name} is not allowed in pure logic.` })),
      ],
      'no-restricted-syntax': [
        'error',
        typedCatch,
        {
          selector: 'TryStatement',
          message: 'Rule Q1: no try/catch in pure logic. Return err(...).',
        },
        {
          selector: 'ThrowStatement',
          message: 'Rule Q1: no throw in pure logic. Return err(...).',
        },
        {
          selector: "NewExpression[callee.name='Date']",
          message: 'Rule Q1: no clock in pure logic.',
        },
        {
          selector: "MemberExpression[object.name='Date']",
          message: 'Rule Q1: no clock in pure logic.',
        },
        {
          selector: "MemberExpression[object.name='Math'][property.name='random']",
          message: 'Rule Q1: no randomness in pure logic.',
        },
        { selector: 'ImportExpression', message: 'Rule Q1: no dynamic import in pure logic.' },
      ],
    },
  },
  {
    // V3: no skip or focus markers, and no empty test bodies.
    files: TESTS,
    rules: {
      '@typescript-eslint/no-non-null-assertion': 'off',
      'no-restricted-syntax': [
        'error',
        typedCatch,
        {
          selector: 'CallExpression[callee.property.name=/^(skip|only|todo|skipIf|runIf|fails)$/]',
          message: 'Rule V3: skip, focus, and todo markers are not allowed.',
        },
        {
          selector: 'CallExpression[callee.name=/^(xit|xtest|xdescribe|fit|fdescribe|ftest)$/]',
          message: 'Rule V3: skip and focus markers are not allowed.',
        },
        {
          selector:
            'MemberExpression[property.name=/^(skip|only|todo|skipIf|runIf|fails)$/][object.name=/^(it|test|describe|suite|bench)$/]',
          message: 'Rule V3: skip, focus, and todo markers are not allowed.',
        },
        {
          selector:
            'CallExpression[callee.name=/^(it|test)$/] > :function > BlockStatement[body.length=0]',
          message: 'Rule V3: a test body must not be empty.',
        },
        {
          selector: 'CallExpression[callee.name=/^(it|test)$/][arguments.length=1]',
          message: 'Rule V3: a test must have a body.',
        },
      ],
    },
  },
  {
    files: ['**/*.js', '**/*.mjs'],
    ...tseslint.configs.disableTypeChecked,
  },
);
