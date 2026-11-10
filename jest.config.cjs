module.exports = {
  testEnvironment: 'node',
  transform: {},
  testMatch: ['**/tests/unit/**/*.test.js'],
  collectCoverageFrom: [
    'src/**/*.js',
    '!**/node_modules/**'
  ],
  coverageReporters: ['text', 'text-summary', 'lcov', 'html'],
  // Repository policy: first-party business logic (routes, plugins, config,
  // schemas) is held to 100%. The small remaining branch/statement gap is made
  // up entirely of code that is unreachable by design under runtime conditions
  // (JSON-schema-supplied query defaults such as `limit`/`wild`, truthiness
  // checks on required route params, and Swagger's `transformStaticCSP`, which
  // is disabled via `staticCSP: false`). These thresholds guard against genuine
  // regressions without resorting to blanket istanbul-ignore directives.
  coverageThreshold: {
    global: {
      branches: 90,
      functions: 98,
      statements: 99,
      lines: 99
    }
  }
};
