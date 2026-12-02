# Core Components

[← Back to DeepWiki Home](./README.md)

Detailed, file-by-file reference. For endpoint-level detail (paths, request/response bodies), see [API Reference](./api-reference.md).

## `src/app.js` — Entry point

```js
import fastify from './server.js';
import { APP_PORT, APP_HOST, NODE_ENV } from './config/env.js';

const start = async () => {
  try {
    await fastify.listen({ port: APP_PORT, host: APP_HOST });
    fastify.log.info(`Node Environment: ${NODE_ENV}`);
    fastify.log.info(`Swagger UI available at http://${APP_HOST}:${APP_PORT}/api-docs`);
  } catch (err) {
    fastify.log.error(err);
    process.exit(1);
  }
};
start();
```

- **Inputs:** the already-configured `fastify` instance (side effect of importing `server.js`), plus `APP_PORT`/`APP_HOST`/`NODE_ENV` from `config/env.js`.
- **Outputs:** a listening HTTP server, or process exit code `1` on failure.
- **Tested by:** `tests/unit/app.test.js`, which mocks `../../src/server.js` and `../../src/config/env.js` to verify both the success path (`listen` resolves → two `log.info` calls) and the failure path (`listen` rejects → `log.error` + `process.exit(1)`).

## `src/server.js` — Fastify instance & wiring

Responsibilities:

1. **Logger selection** based on `NODE_ENV` (see [Architecture § Logging](./architecture.md#logging)).
2. **Fastify instantiation** with `bodyLimit: 100 * 1024 * 1024` (100 MB), `maxParamLength: 200` (raised above Fastify's default of 100 to accommodate longer path parameters such as dictionary versions or script IDs) and `genReqId: () => randomUUID()` (request ids are UUIDs, unique across restarts; error replies quote them as a reference).
3. **Plugin registration** — `authPlugin` (with `{ secret: PUBLIC_PEM }`), then `arangoPlugin`, then Swagger/Swagger UI, then the global error handler, then all six route plugins under the `api/v4` prefix.
4. **Swagger configuration** — `openapi.info.title = 'Project Config Service API'`, `bearerAuth` security scheme (`type: http`, `scheme: bearer`, `bearerFormat: JWT`), server URL built from `APP_HOST`/`APP_PORT`. Swagger UI is mounted at `/api-docs` with `docExpansion: 'list'`, `deepLinking: true`, and `staticCSP: false` (no Content-Security-Policy header is set for the docs UI — see [Security](./security.md)).
5. **Global error handler** (see [Error Handling](./error-handling.md)).
6. **Route mounting** for `health`, `dictionary`, `dictionaryContent`, `vnv`, `customScript`, `stepPalette`.
7. **Default export**: the configured `fastify` instance (imported by `app.js` and by every route-plugin test file that needs a real Fastify app).

## `src/config/env.js` — Configuration loading

```js
import dotenv from 'dotenv';
dotenv.config({ quiet: true });

export const APP_PORT = process.env.APP_PORT || 5000;
export const APP_HOST = process.env.APP_HOST || '0.0.0.0';
export const NODE_ENV = process.env.NODE_ENV || 'production';
export const LOG_LEVEL = process.env.LOG_LEVEL || 'info';
export const ARANGO_URL = process.env.ARANGO_URL || 'http://localhost:8529';
export const ARANGO_DB_NAME = process.env.ARANGO_DB_NAME || 'project_config';
export const ARANGO_USERNAME = process.env.ARANGO_USERNAME || '';
export const ARANGO_PASSWORD = process.env.ARANGO_PASSWORD || '';
export const PUBLIC_PEM = process.env.PUBLIC_PEM;
export const COLLECTION_NAMES = ['dictionary', 'command', 'channel', 'evr', 'mil1553', 'vnv', 'custom_script', 'step_palette'];
```

This is the **single source of truth** for environment-derived configuration; no other module in `src/` reads these particular `process.env` keys directly. `dotenv.config({ quiet: true })` loads a `.env` file from the process's working directory (if present) before the `process.env.X || default` fallbacks are evaluated; `quiet: true` suppresses dotenv's own startup log line. Full variable reference: [Configuration](./configuration.md).

## `src/config/seed_builtin_steps.js` — Built-in step seed data

Exports `BUILTIN_STEPS`, a static array of 25 step definitions (e.g. `SECTION`, `CMD`, `QUERY_EVR`, `CUSTOM_SCRIPT`, `WAIT_EVR`, `VERIFICATION_ITEM`, …), each with `step_type`, `step_display_name`, `palette_category`, `enable_disable`, `comp`, `category`, `path`, and `is_nestable`. This file is the **only** place that defines what built-in steps exist — `src/plugins/arangodb.js` treats it as the desired end state and reconciles the `step_palette` collection to match it on every startup (see next section, and [Extending the Service](./extending.md) for how to add one).

## `src/plugins/arangodb.js` — Database plugin

Exported as `fp(arangoPlugin, { name: 'fastify-arangodb' })`. On registration it, in order:

1. Connects via `new Database({ url: ARANGO_URL, auth: { username: ARANGO_USERNAME, password: ARANGO_PASSWORD } })` (arangojs).
2. Ensures the target database (`ARANGO_DB_NAME`) exists, creating it via the `_system` database if `listDatabases()` doesn't include it.
3. Ensures every collection in `COLLECTION_NAMES` exists (`collection.exists()` → `collection.create()`).
4. Ensures a fixed set of **persistent indexes**, each `unique`, most `sparse` (the `dictionary` composite index is `sparse: false`):

   | Collection | Fields | Notes |
   |---|---|---|
   | `dictionary` | `dictionary_type`, `dictionary_version` | not sparse — enforces every dictionary doc has both fields |
   | `command` | `dictionary_type`, `dictionary_version`, `command_stem` | sparse |
   | `evr` | `dictionary_type`, `dictionary_version`, `evr_id`, `evr_name` | sparse |
   | `channel` | `dictionary_type`, `dictionary_version`, `channel_id`, `channel_name` | sparse |
   | `mil1553` | `dictionary_type`, `dictionary_version`, `mil1553_name` | sparse |
   | `vnv` | `vi_id` | sparse |
   | `custom_script` | `script_id` | sparse (separate index) |
   | `custom_script` | `script_path` | sparse (separate index) |
   | `step_palette` | `step_type` | sparse — built-in steps |
   | `step_palette` | `step_id` | sparse — custom steps |

   These indexes are the actual mechanism behind the API's `409 Conflict` "already exists" responses at the database level, though most routes also perform an explicit pre-check query before inserting (see [API Reference](./api-reference.md)).

5. **Syncs `BUILTIN_STEPS` into `step_palette`** (upsert-and-prune):
   - Reads all existing docs where `step_type != null` (i.e. all current built-in steps).
   - For each entry in `BUILTIN_STEPS`: if a doc with that `step_type` exists, `UPDATE`s its display fields (`step_display_name`, `palette_category`, `enable_disable`, `comp`, `category`, `path`, `is_nestable`); otherwise `save()`s a new document. A duplicate-key error (`err.errorNum === 1210`) is swallowed and counted as `skipped` (documented as a race-condition guard); any other error is logged but does not abort the sync.
   - For each **existing** built-in step whose `step_type` is **not** present in the current `BUILTIN_STEPS` array, the document is removed from `step_palette` via AQL `REMOVE`.
   - Logs a summary line: `Built-in steps synced: N added, N updated, N removed, N skipped`.
   - **This means editing `seed_builtin_steps.js` and restarting the service is sufficient to add, rename, or delete built-in steps** — no migration script is needed. Custom steps (identified by `step_id`, not `step_type`) are never touched by this process.
6. Decorates `fastify.db = db` and registers an `onClose` hook that calls `db.close?.()`.
7. On any failure in the above, logs the error and throws `Failed to connect to ArangoDB: <message>`, aborting startup (see [Architecture](./architecture.md#startup-sequence)).

Tested by `tests/unit/plugins/arangodb.test.js`, which mocks the `arangojs` module entirely and exercises: DB/collection creation branches, the upsert/skip/remove branches of the step sync (including the `errorNum === 1210` skip path and a generic-error logging path), and the `onClose` hook.

## `src/plugins/auth.js` — Authentication plugin

```js
async function authPlugin(fastify, options) {
  const { secret } = options;
  if (!secret) throw new Error('Secret must be provided for auth plugin');

  fastify.decorate('authenticate', async function (request, reply) {
    const authHeader = request.headers.authorization;
    if (!authHeader || !authHeader.toLowerCase().startsWith('bearer ')) {
      return reply.code(401).send({ message: 'Missing or invalid Authorization header' });
    }
    const token = authHeader.slice(7);
    try {
      request.user = jwt.verify(token, secret, { algorithms: ['RS256'] });
    } catch (err) {
      return reply.code(401).send({ message: 'Invalid or expired token' });
    }
  });

  fastify.decorate('requireScope', function (scope) {
    return async function checkScope(request, reply) {
      // scopes: [{ scope, venue_group_id }] or ['name', ...]
      if (!names(request.user?.scopes).includes(scope)) {
        return reply.code(403).send({ message: 'user does not have the permission' });
      }
    };
  });
}
export default fp(authPlugin);
```
(simplified; see the source for the exact code)

- **Fails fast at registration time** if `secret` (i.e. `PUBLIC_PEM`) is falsy — this is what causes the whole server to fail to start when `PUBLIC_PEM` is unset (see [Configuration](./configuration.md) and [Troubleshooting](./troubleshooting.md)).
- Decorates `fastify.authenticate`, which verifies a token's signature/expiry with `jwt.verify(token, secret, { algorithms: ['RS256'] })` and attaches the payload to `request.user`. It does not issue tokens.
- Decorates `fastify.requireScope(scope)`, which returns a hook that sends `403` unless `request.user.scopes` contains `scope` (object or string form).
- Every route except `/health` uses both as `onRequest` hooks: `onRequest: [fastify.authenticate, fastify.requireScope('basic' | 'config_mgmt')]` (see [Security](./security.md) for which routes need which scope).
- Tested by `tests/unit/plugins/auth.test.js`; `tests/unit/security.test.js` checks every route of the real server.

## `src/utils/errorReply.js` — generic error replies

`sendError(request, reply, error, action, statusCode = 400)` is used by every route `catch` block for unexpected errors. It logs the real error with `request.log.error` (tagged with the request id) and sends a generic message with a hint and the request id as a reference, so database details never reach the caller. See [Error Handling](./error-handling.md). Tested by `tests/unit/utils/errorReply.test.js`.

## `src/schemas/*` — JSON Schema definitions

Each schema file exports one JSON Schema object per route (e.g. `createDictionarySchema`, `getCommandsSchema`), each shaped as a Fastify route `schema` option (`params`, `querystring`, `body`, `response`, plus `summary`/`description`/`tags`/`security` metadata consumed by Swagger). These schemas serve **three simultaneous purposes**:

1. **Request validation** — Fastify uses `ajv` under the hood to validate incoming `params`/`querystring`/`body` against the schema before the handler runs; failures surface as `error.validation` in the global error handler (see [Error Handling](./error-handling.md)).
2. **Response documentation/serialization** — the `response` block documents each status code's shape for Swagger; Fastify also uses matching response schemas to serialize the reply.
3. **Swagger/OpenAPI generation** — `@fastify/swagger` reads `summary`, `description`, `tags`, `security`, and the schema shapes to build the spec served at `/api-docs/json`.

`src/schemas/shared_schemas/sharedSchemas.js` centralizes the standard error shapes:

```js
export const commonErrorResponses = {
  400: validationErrorSchema,      // { message, details: [ { instancePath, message, keyword, params } ] }
  401: unauthorizedErrorSchema,    // { message }
  403: forbiddenErrorSchema,       // { message }  — returned by requireScope when a scope is missing
  404: notFoundErrorSchema,        // { message }
  500: internalServerErrorSchema,  // { message }
};
```

Every route schema spreads `...commonErrorResponses` into its `response` map. `403 Forbidden` is produced by `fastify.requireScope` when the token lacks the route's scope (see [Security](./security.md)). Each schema's `security` block names that scope (`[{ bearerAuth: ['basic'] }]` or `['config_mgmt']`).

Per-resource schema files and their primary object shapes:

| File | Primary object(s) | Notable nested types |
|---|---|---|
| `healthSchema.js` | `{ status: string }` | — |
| `dictionarySchema.js` | dictionary (`dictionary_type`, `dictionary_version`, `dictionary_description`, `state`, `creation_date`) | — |
| `dictionaryContentSchema.js` | `command`, `evr`, `channel`, `mil1553Details` | `argumentSchema`, `enumerationsSchema`, `allowableRangeSchema` |
| `vnvSchema.js` | `verificationItem` (`vi_id`, `vi_name`, `vi_owner`, `vi_type`, `vi_text`, `vas[]`, `vacs[]`) | — |
| `customScriptSchema.js` | `CustomScript` (`script_id`, `spec_hash`, `script_path`, `script_name`, `is_command`, `description`, `hash`, `status`, `inputs[]`, `entries[]`, `outputs[]`, `output_array`, `layout[]`) | `ScriptInput`, `ScriptOutput`, `ScriptOutputArray`, `Layout`/`LayoutField`/`LayoutDisplay`/`Icon`/`HeaderLayout` (UI layout DSL for procedure-building tools) |
| `stepPaletteSchema.js` | `PaletteBuiltInStep`, `PaletteCustomStep` / `PaletteCustomStepResponse` | `BuiltInStepType` (the 25-value `step_type` enum, kept in sync with `seed_builtin_steps.js` by convention, not by code generation) |

## Related pages

- [API Reference](./api-reference.md) — endpoint-level detail per route plugin.
- [Data Flow](./data-flow.md) — how these components interact during a request.
- [Error Handling](./error-handling.md) — the global handler referenced above.
