# Repository Structure

[← Back to DeepWiki Home](./README.md)

This page explains what each top-level directory is responsible for and how they depend on one another. For per-file behavioral detail, see [Core Components](./core-components.md).

## Top-level layout

```text
.
├── src/
│   ├── app.js                     # Process entry point
│   ├── server.js                  # Fastify instance construction & wiring
│   ├── config/
│   │   ├── env.js                 # Environment variable loading & defaults
│   │   └── seed_builtin_steps.js  # Source-of-truth list of built-in step_palette entries
│   ├── plugins/
│   │   ├── arangodb.js            # ArangoDB connection, bootstrap, decorates fastify.db
│   │   └── auth.js                # JWT (RS256) verification, decorates fastify.authenticate + requireScope
│   ├── routes/                    # One Fastify plugin per resource family
│   │   ├── health.js
│   │   ├── dictionary.js
│   │   ├── dictionaryContent.js
│   │   ├── vnv.js
│   │   ├── customScript.js
│   │   └── stepPalette.js
│   ├── schemas/                   # JSON Schema definitions consumed by routes + Swagger
│   │   ├── healthSchema.js
│   │   ├── dictionarySchema.js
│   │   ├── dictionaryContentSchema.js
│   │   ├── vnvSchema.js
│   │   ├── customScriptSchema.js
│   │   ├── stepPaletteSchema.js
│   │   └── shared_schemas/sharedSchemas.js
│   └── utils/
│       └── errorReply.js          # sendError: generic error replies, real error logged
├── tests/unit/
│   ├── app.test.js                # Entry-point behavior (listen success/failure)
│   ├── server.test.js             # Fastify wiring, error handler, swagger, logger fallback
│   ├── security.test.js           # Real server: scopes, RS256 and error replies on all 50 routes
│   ├── config.test.js             # env.js defaults/overrides, seed data shape, schema exports
│   ├── mocks/testHelpers.js       # Shared ArangoDB/Fastify test doubles
│   ├── plugins/                   # arangodb.js & auth.js plugin tests
│   ├── utils/                     # errorReply.js tests
│   └── routes/                    # One test file per route plugin
├── openapi.yaml                   # Standalone OpenAPI 3.0.3 document (see note below)
├── jest.config.cjs                # Jest ESM config + coverage thresholds
├── Dockerfile                     # Production container image build
├── .github/workflows/ci.yml       # GitHub Actions CI (test + docker build)
├── .nvmrc                         # Pinned Node version (24.22.1)
└── package.json                   # Dependencies, npm scripts, engines constraint
```

## Directory relationships

```mermaid
flowchart TD
    app[src/app.js] --> server[src/server.js]
    server --> config[src/config/env.js]
    server --> plugins_auth[src/plugins/auth.js]
    server --> plugins_arango[src/plugins/arangodb.js]
    server --> routes[src/routes/*.js]
    plugins_arango --> config
    plugins_arango --> seed[src/config/seed_builtin_steps.js]
    routes --> schemas[src/schemas/*.js]
    routes -->|fastify.db / fastify.authenticate decorators| plugins_arango
    routes --> plugins_auth
    schemas --> shared[src/schemas/shared_schemas/sharedSchemas.js]
    tests[tests/unit/**] -.exercises.-> src[src/**]
```

- **`src/config`** is a pure dependency provider: `env.js` centralizes all environment variable reads (nothing else in `src/` reads `process.env` directly for these settings), and `seed_builtin_steps.js` is imported only by `src/plugins/arangodb.js`.
- **`src/plugins`** provides cross-cutting decorators consumed by every route plugin: `fastify.db` (from `arangodb.js`), and `fastify.authenticate` and `fastify.requireScope` (from `auth.js`). Both are registered with [`fastify-plugin`](https://github.com/fastify/fastify-plugin) (`fp(...)`) so their decorators are visible outside their own encapsulation context — this is why route plugins registered later in `server.js` can call `fastify.db.collection(...)` and use `fastify.authenticate` and `fastify.requireScope(...)` as `onRequest` hooks.
- **`src/routes`** contains the actual business logic (AQL queries, validation branching, HTTP status codes). Each file imports its schema definitions from the matching file in `src/schemas` and is registered in `src/server.js` with the prefix `api/v4` (health uses `/api/v4`; see [Architecture](./architecture.md) for the significance of this).
- **`src/schemas`** contains only data — JSON Schema objects — with no business logic. `shared_schemas/sharedSchemas.js` centralizes the standard error response shapes (`400/401/403/404/500`) reused across every route schema via `commonErrorResponses`.
- **`tests/unit`** mirrors `src/` (routes, plugins, config) plus top-level `app.test.js`/`server.test.js`. `tests/unit/mocks/testHelpers.js` is the shared fixture layer — see [Testing](./testing.md).
- **`openapi.yaml`** is a large (≈18,000-line), version-controlled OpenAPI document whose `info`, `components.securitySchemes`, and `paths` mirror what `@fastify/swagger` generates from the route schemas at runtime (compare its header to the `fastify.register(fastifySwagger, {...})` call in `src/server.js`). **The repository contains no script or CI step that regenerates `openapi.yaml`** — how it is kept in sync with the live schemas is not documented in this repository; treat it as a point-in-time export rather than a build artifact guaranteed to be current.
- **`Dockerfile`** only copies `src/` into the image (not `tests/`, `openapi.yaml`, or docs) and installs production dependencies only (`npm ci --omit=dev`).
- **`.github/workflows/ci.yml`** defines this repository's CI — see [CI/CD](./ci-cd.md).

## Directories not covered above

- **`coverage/`, `test-reports/`** — generated output directories (Jest coverage reports / test reports); both are `.gitignore`d (`coverage`, `tests/test-reports/`) and are empty in a fresh checkout.
- **`node_modules/`** — standard npm dependency tree, ignored.
