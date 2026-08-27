# Error Handling

[← Back to DeepWiki Home](./README.md)

There are two layers of error handling in this service: **per-route `try/catch` blocks** (the majority of actual error responses) and a **global Fastify error handler** in `src/server.js` (the backstop for anything a route doesn't catch itself, plus all schema-validation failures).

## Global error handler (`src/server.js`)

```js
fastify.setErrorHandler((error, request, reply) => {
  fastify.log.error(error, 'An error occurred');

  const statusCode = error.statusCode && error.statusCode >= 400 ? error.statusCode : 500;
  const response = {
    statusCode: statusCode,
    error: error.validation ? 'Validation Error' : (error.name && statusCode !== 500 ? error.name : 'Internal Server Error'),
    message: error.validation ? error.message : (statusCode === 500 && process.env.NODE_ENV !== 'development' ? 'An unexpected error occurred' : error.message)
  };
  if (error.validation) {
    response.details = error.validation;
  }
  reply.status(statusCode).send(response);
});
```

Behavior, precisely:

- **Every** error reaching this handler is logged via `fastify.log.error(error, 'An error occurred')` — this always happens, regardless of status code.
- **Status code:** uses `error.statusCode` if it's `>= 400`; otherwise defaults to `500`. This means any thrown error with a `.statusCode` property (e.g. Fastify's own errors, or a manually constructed error) is passed through as-is.
- **`error` field:**
  - `'Validation Error'` if `error.validation` is set (this is how Fastify/ajv marks schema-validation failures).
  - Otherwise, `error.name` if present **and** the status isn't `500` (e.g. a custom error class name).
  - Otherwise, `'Internal Server Error'`.
- **`message` field:**
  - The raw `error.message` for validation errors.
  - For genuine `500`s, the raw message is only exposed when `process.env.NODE_ENV === 'development'`; otherwise it's replaced with the generic `'An unexpected error occurred'` — this prevents leaking internal error details (e.g. database connection strings, stack info) in non-development environments.
  - For non-500, non-validation errors, the raw `error.message` is always sent.
- **`details`:** only present for validation errors, set to ajv's `error.validation` array (each entry has `instancePath`, `message`, `keyword`, `params` — matches `validationErrorSchema` in `src/schemas/shared_schemas/sharedSchemas.js`).

This exact behavior (including the `NODE_ENV`-gated message and the `TeapotError`/`statusCode` passthrough case) is directly exercised by `tests/unit/server.test.js`.

## Per-route error handling (the common case)

Nearly every handler in `src/routes/*.js` wraps its body in `try { ... } catch (error) { ... }` and formats its own response, meaning **the global handler is rarely reached in normal operation** — it mainly catches schema-validation failures (which occur before the handler runs, so no route `try/catch` is involved) and any bug that produces an uncaught throw.

Patterns observed, by route file:

| File | Typical catch-block response | Notes |
|---|---|---|
| `dictionary.js` | `reply.code(400).send({ error: 'Bad Request', message: error.message })` for most catches; explicit `404` for not-found; explicit `409` for duplicates; the DELETE handler additionally checks `error.message.includes('document not found')` to distinguish a `404` from a generic `500` | The only handler in the repo that string-matches an error message to choose a status code. |
| `dictionaryContent.js` | Same `400`/`404`/`409` pattern as `dictionary.js`, repeated identically for commands/EVRs/channels/MIL-1553 | `fastify.log.error(error, 'Failed to save ...')` is called explicitly on create-handler failures, but not on get/patch/delete failures. |
| `vnv.js` | Same `400`/`404`/`409` pattern | `fastify.log.error` called only on the create-handler's catch. |
| `customScript.js` | Mostly `400` on any catch (including DB errors); explicit `404` on not-found; explicit `409` on the delete-blocked-by-step_palette-reference case | No explicit `fastify.log.error` calls in this file's catch blocks. |
| `stepPalette.js` | Uses `500` (`Internal Server Error`) as the generic catch-all instead of `400` for built-in-step and most custom-step handlers, with explicit `404` for not-found; the `bulk_query` handler for custom steps uses `400` instead of `500` | **This file is the outlier** — it favors `500` for generic failures where every other route file in the repository favors `400`. This is an observed inconsistency in the codebase, not a documented convention. |
| `health.js` | No `try/catch` — the handler cannot fail (it returns a static object) | |

**Practical implication:** a transient ArangoDB error during a `dictionary.js`/`dictionaryContent.js`/`vnv.js`/`customScript.js` request will typically surface to the client as a `400 Bad Request` (even though the actual cause is a server-side/database issue), whereas the same class of failure in `stepPalette.js` surfaces as a `500 Internal Server Error`. Anyone consuming this API programmatically should not assume `400` always means "client sent bad data" for every endpoint.

## Logging

All logging goes through Fastify's Pino-based `fastify.log` (see [Architecture § Logging](./architecture.md#logging)). There is no separate application logger, no log-shipping/aggregation configuration, and no correlation-ID middleware in `src/` — Fastify's built-in per-request logger (`request.log`) is available but is not explicitly used in any route handler (handlers use `fastify.log`, not `request.log`).

## Retries & recovery

No retry logic exists anywhere in `src/` — not for ArangoDB queries, not for JWT verification, not at startup (a failed ArangoDB connection at startup is fatal; see [Troubleshooting](./troubleshooting.md)). There is no circuit breaker, backoff, or reconnect logic for the ArangoDB connection after the initial bootstrap in `arangodb.js` — if the database becomes unreachable *after* successful startup, individual request handlers will simply have their `fastify.db.query(...)`/`collection.*` calls reject, which is then caught by that route's own `try/catch` (producing a `400` or `500` per the table above) rather than by any dedicated reconnection mechanism.

## Related pages

- [Data Flow](./data-flow.md) — where in the request lifecycle each error type is produced.
- [Security](./security.md) — the auth-specific `401` responses, handled separately in `src/plugins/auth.js`.
- [API Reference](./api-reference.md) — endpoint-specific status codes.
