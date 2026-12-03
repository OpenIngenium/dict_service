# Testing

[← Back to DeepWiki Home](./README.md)

## Framework & invocation

Tests use **Jest 30**, run via:

```bash
npm test               # node --experimental-vm-modules node_modules/jest/bin/jest.js
npm run test:watch      # ... --watch
npm run test:coverage    # ... --coverage
```

The `--experimental-vm-modules` flag is required because the project is pure ESM (`"type": "module"`) and the tests use `jest.unstable_mockModule` (an ESM-specific Jest API) extensively — this is why the scripts invoke Jest's binary directly through `node` rather than a plain `jest` CLI call.

`jest.config.cjs`:

```js
module.exports = {
  testEnvironment: 'node',
  transform: {},
  testMatch: ['**/tests/unit/**/*.test.js'],
  collectCoverageFrom: ['src/**/*.js', '!**/node_modules/**'],
  coverageReporters: ['text', 'text-summary', 'lcov', 'html'],
  coverageThreshold: {
    global: { branches: 90, functions: 98, statements: 99, lines: 99 }
  }
};
```

`transform: {}` means **no transpilation** — the test files and `src/` must already be valid Node ESM as-written (no Babel/TypeScript step).

## Coverage thresholds

| Metric | Threshold |
|---|---|
| Branches | 90% |
| Functions | 98% |
| Statements | 99% |
| Lines | 99% |

Per the comment in `jest.config.cjs`, the repository's stated policy is that first-party business logic (routes, plugins, config, schemas) is held to 100%, and the small remaining gap consists of code that's unreachable by design under normal runtime conditions — e.g. JSON-Schema-supplied query defaults, truthiness checks on required route params, and Swagger's `transformStaticCSP` (disabled via `staticCSP: false`). `npm run test:coverage` fails the process (non-zero exit) if any threshold is not met, which is what CI relies on (see [CI/CD](./ci-cd.md)).

## Test structure

```text
tests/unit/
├── app.test.js              # src/app.js — listen success/failure paths
├── server.test.js            # src/server.js — routes, error handler branches, swagger, logger fallback
├── security.test.js          # real src/server.js: scope, RS256 and error-reply checks on all 50 routes
├── config.test.js             # src/config/env.js defaults/overrides, seed data shape, schema module exports
├── mocks/testHelpers.js         # shared fixtures (see below)
├── plugins/
│   ├── arangodb.test.js        # src/plugins/arangodb.js — bootstrap, index creation, step sync branches
│   └── auth.test.js             # src/plugins/auth.js — header/token validation, RS256 pin, requireScope
├── utils/
│   └── errorReply.test.js       # src/utils/errorReply.js — generic message, reference, real error logged
└── routes/
    ├── health.test.js
    ├── dictionary.test.js
    ├── dictionaryContent.test.js
    ├── vnv.test.js
    ├── customScript.test.js
    └── stepPalette.test.js
```

Every file under `tests/unit/` maps to exactly one file under `src/` (or to `src/app.js`/`src/server.js` directly), so navigating from a component to its test (or vice versa) is a 1:1 path lookup.

## Shared fixtures — `tests/unit/mocks/testHelpers.js`

```js
createMockCollection(name)   // { name, byExample, save, saveAll, update, remove, exists, create, ensureIndex } — all jest.fn()
createMockDb()                // { collection: jest.fn(name => cached mock collection), query: jest.fn(), close: jest.fn() }
makeCursor({ all, next, extra }) // mock AQL cursor: { all: jest.fn().mockResolvedValue(all), next: jest.fn().mockResolvedValue(next), extra }
buildTestApp(routePlugin, { db, authenticate, requireScope, prefix = '/api/v4' })
  // new Fastify() with fastify.decorate('db' | 'authenticate' | 'requireScope', ...) pre-set,
  // then registers the route plugin under `prefix` and awaits `.ready()`
```

This is the backbone of every route test: route plugins are tested **in isolation** from real ArangoDB and real JWT verification by injecting mock `db`/`authenticate`/`requireScope` decorators via `buildTestApp`. The real auth and scope checks are covered by `plugins/auth.test.js` and, across every route of the real server, by `security.test.js`. A typical route test (see `tests/unit/routes/dictionary.test.js`) queues up mock cursor responses on `db.query` (via `mockResolvedValueOnce`) in the exact order the handler is expected to issue them, then asserts on the HTTP response from `app.inject(...)`.

## What's mocked vs. real

- **Mocked always in route tests:** ArangoDB (`fastify.db`), authentication (`fastify.authenticate` defaults to a no-op `async () => {}` and `fastify.requireScope` to `() => async () => {}` unless overridden). No real network I/O occurs.
- **Mocked in `server.test.js`/`security.test.js`/`arangodb.test.js`:** the `arangojs` module itself, via `jest.unstable_mockModule('arangojs', ...)`, so even the "integration-flavored" tests that import the real `server.js`/`arangodb.js` never touch a real database.
- **Mocked in `auth.test.js` and `security.test.js`:** nothing needs mocking for the crypto — real `jsonwebtoken` is used with a throwaway RS256 key pair generated in the test (`crypto.generateKeyPairSync`), since JWT verification is pure computation with no I/O.
- **Real:** the actual Fastify instance, route registration, JSON Schema validation (ajv), and the global error handler — these run for real in every test, which is how `server.test.js` can assert on actual validation-error response shapes.

## CI enforcement

GitHub Actions (`.github/workflows/ci.yml`) runs `npm run test:coverage` on every push/PR to `devel`/`main` — see [CI/CD](./ci-cd.md). There is no separate "integration test" or "e2e test" stage in this repository; `tests/unit/` (despite some tests exercising the full Fastify app via `.inject()`) is the entire automated test suite.

## Related pages

- [CI/CD](./ci-cd.md) — how these commands run in GitHub Actions.
- [Extending the Service](./extending.md) — how to add tests for new resources.
