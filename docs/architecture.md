# Architecture

[← Back to DeepWiki Home](./README.md)

## Process model

The service is a single Fastify process. There is no separate worker/queue tier, no background job scheduler, and no caching layer anywhere in `src/` — every read/write goes straight to ArangoDB inside the HTTP request lifecycle. This is an **observed implementation** fact (no `setInterval`/cron/queue library appears in `package.json` or `src/`), not a documented design decision — the repository does not explain why background processing was not used.

## Startup sequence

`src/app.js` is the only entry point (`package.json#main` and the `start`/`dev` npm scripts both point at it). It imports the already-constructed `fastify` instance from `src/server.js` and calls `.listen()`:

```mermaid
sequenceDiagram
    participant Node as node src/app.js
    participant Server as server.js (module init)
    participant Auth as auth.js plugin
    participant Arango as arangodb.js plugin
    participant DB as ArangoDB

    Node->>Server: import fastify from './server.js'
    Note over Server: Fastify() instance created;<br/>fastify.register(authPlugin, {secret: PUBLIC_PEM})<br/>fastify.register(arangoPlugin)<br/>fastify.register(swagger / swagger-ui)<br/>fastify.setErrorHandler(...)<br/>fastify.register(route plugins, {prefix: 'api/v4'})
    Node->>Server: fastify.listen({port: APP_PORT, host: APP_HOST})
    Server->>Auth: authPlugin(fastify, {secret})
    Auth-->>Server: throws Error('Secret must be provided...') if PUBLIC_PEM is falsy
    Server->>Arango: arangoPlugin(fastify, {})
    Arango->>DB: systemDb.listDatabases() → createDatabase(ARANGO_DB_NAME) if missing
    Arango->>DB: for each COLLECTION_NAMES entry: collection.exists() → collection.create() if missing
    Arango->>DB: ensureIndex() for each entry in indexDefinitions (persistent, unique, sparse)
    Arango->>DB: sync BUILTIN_STEPS into step_palette (upsert + remove stale)
    Arango-->>Server: fastify.decorate('db', db); addHook('onClose', ...)
    Server-->>Node: listen() resolves
    Node->>Node: fastify.log.info(Node Environment / Swagger UI URL)
```

If `arangoPlugin` throws (connection failure, `listDatabases()` rejection, etc.), the error is logged and re-thrown as `Failed to connect to ArangoDB: <message>`, which propagates out of `fastify.listen()`; `app.js`'s `catch` block then logs the error and calls `process.exit(1)`. **The process does not start in a degraded/partial state — ArangoDB availability is a hard startup dependency.**

## Runtime components

| Component | File | Role |
|---|---|---|
| Entry point | `src/app.js` | Starts the server, handles top-level startup failure |
| Fastify instance & wiring | `src/server.js` | Logger config, plugin registration order, global error handler, Swagger, route mounting |
| Auth plugin | `src/plugins/auth.js` | Verifies RS256 JWT bearer tokens; decorates `fastify.authenticate` and `fastify.requireScope` |
| Error replies | `src/utils/errorReply.js` | `sendError`: logs the real error, sends a generic message with a reference |
| ArangoDB plugin | `src/plugins/arangodb.js` | Connects to ArangoDB, bootstraps schema (DB/collections/indexes), seeds `step_palette`; decorates `fastify.db` |
| Route plugins | `src/routes/*.js` | HTTP handlers, AQL queries, request/response shaping |
| Schemas | `src/schemas/*.js` | JSON Schema used for Fastify request validation, response serialization, and Swagger generation |
| Config | `src/config/env.js`, `src/config/seed_builtin_steps.js` | Environment variable defaults; built-in step seed data |

## Plugin registration order (from `src/server.js`)

```js
fastify.register(authPlugin, { secret: PUBLIC_PEM });   // decorates fastify.authenticate and fastify.requireScope
fastify.register(arangoPlugin);                          // decorates fastify.db
fastify.register(fastifySwagger, { ... });
fastify.register(fastifySwaggerUi, { routePrefix: '/api-docs', ... });
fastify.setErrorHandler((error, request, reply) => { ... });
fastify.register(healthRoutes, { prefix: '/api/v4' });
fastify.register(dictionaryRoutes, { prefix: 'api/v4' });
fastify.register(dictionaryContentRoutes, { prefix: 'api/v4' });
fastify.register(vnvRoutes, { prefix: 'api/v4' });
fastify.register(customScriptRoutes, { prefix: 'api/v4' });
fastify.register(stepPaletteRoutes, { prefix: 'api/v4' });
```

Both `authPlugin` and `arangoPlugin` are wrapped with [`fastify-plugin`](https://www.npmjs.com/package/fastify-plugin) (`fp(...)`), which is why `fastify.db`, `fastify.authenticate` and `fastify.requireScope` are visible to route plugins registered afterward even though Fastify plugins are normally encapsulated. Route plugins access their required collection(s) via `fastify.db.collection('<name>')` at plugin-registration time (e.g. `const collection = fastify.db.collection('dictionary')` in `dictionary.js`), meaning `arangoPlugin` must finish registering — and therefore finish its full bootstrap sequence — before route plugins are registered, since `fastify.db` would otherwise be `undefined`.

**Observed detail:** `health.js` is registered with prefix `'/api/v4'` (leading slash) while the other five route plugins use `'api/v4'` (no leading slash). Fastify normalizes route prefixes regardless, so both resolve to the same effective path; this is a cosmetic inconsistency in `server.js`, not a functional difference.

## Logging

`src/server.js` selects Fastify's logger transport based on `NODE_ENV` via a lookup map:

```js
const envToLogger = {
  development: { transport: { target: 'pino-pretty', options: { colorize: true, translateTime: 'SYS:standard', ignore: 'pid,hostname', singleLine: true } } },
  production: true,
  test: false,
}
const fastify = Fastify({ logger: envToLogger[NODE_ENV] ?? true, ... })
```

- `development` → pretty, colorized, single-line console logs (via `pino-pretty`).
- `production` → Pino's default structured JSON logs (`logger: true`).
- `test` → logging disabled (`logger: false`), keeping test output clean.
- Any other `NODE_ENV` value → falls back to `true` (structured JSON logs). This fallback is exercised explicitly in `tests/unit/server.test.js` (`'server.js logger fallback'` describe block, using `NODE_ENV=staging`).

`LOG_LEVEL` is read by `src/config/env.js` but is **not** passed into the `Fastify({ logger: ... })` options in `src/server.js` — the exported `LOG_LEVEL` constant exists but this repository's `server.js` does not wire it into Pino's level configuration. This is an observed gap, not a documented behavior.

## Related pages

- [Core Components](./core-components.md) — per-file behavioral detail for everything summarized above.
- [Data Flow](./data-flow.md) — request-level (not just startup-level) sequence diagrams.
- [Configuration](./configuration.md) — full environment variable reference.
