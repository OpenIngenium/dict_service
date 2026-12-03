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

### Unexpected (database) errors: `sendError` (`src/utils/errorReply.js`)

Every route `catch` block for an unexpected error calls `sendError(request, reply, error, action, statusCode = 400)`, which:

1. **logs the real error** server-side with `request.log.error({ err, reference: request.id }, 'Failed to <action>')` (the log line also carries `reqId`), and
2. **sends the caller a generic message with a hint** — never the raw ArangoDB message:

```json
{ "message": "Could not list the commands. Check the values in your request and try again. If it keeps failing, contact an administrator with reference 0f6c1b9e-7d2a-4c1e-9a43-2b8f5d1e6a70." }
```

For `500`s the hint is `"Could not <action> because of a server problem. Try again later. ..."`. The reference is the request id: `src/server.js` sets `genReqId: () => randomUUID()`, so it is unique across restarts and matches the `reqId`/`reference` fields of the log entry. To investigate a reported failure, search the logs for that reference.

Responses that describe the request rather than the database keep their specific messages: validation errors (`400` with `details`), not-found (`404`) and duplicates (`409`).

Status codes, by route file:

| File | Generic catch-all | Other responses |
|---|---|---|
| `dictionary.js` | `400`; the DELETE handler uses `500` | explicit `404` for not-found; explicit `409` for duplicates; the DELETE handler checks `error.message.includes('document not found')` to return a `404` instead of the `500` |
| `dictionaryContent.js` | `400` | same `404`/`409` pattern, repeated for commands/EVRs/channels/MIL-1553 |
| `vnv.js` | `400` | `404`/`409` |
| `customScript.js` | `400` | `404`; `409` when a delete is blocked by a step-palette reference |
| `stepPalette.js` | `500` for built-in-step and most custom-step handlers; `400` for custom-step `bulk_query` | `404`; `400` for duplicate or unknown `step_id`s |
| `health.js` | No `try/catch` — the handler cannot fail (it returns a static object) | |

**Auth errors** (`401`, `403`) come from `src/plugins/auth.js` before validation and the handler run; see [Security](./security.md).

**Practical implication:** a transient ArangoDB error during a `dictionary.js`/`dictionaryContent.js`/`vnv.js`/`customScript.js` request will typically surface to the client as a generic `400 Bad Request` (even though the actual cause is a server-side/database issue), whereas the same class of failure in `stepPalette.js` surfaces as a generic `500 Internal Server Error`. Anyone consuming this API programmatically should not assume `400` always means "client sent bad data" for every endpoint.

## Logging

All logging goes through Fastify's Pino-based logger (see [Architecture § Logging](./architecture.md#logging)). There is no separate application logger and no log-shipping/aggregation configuration in `src/`. Route errors are logged with the per-request logger (`request.log`, via `sendError`), so each entry carries the request id (`reqId`, a UUID) that the caller sees as the error reference.

## Retries & recovery

No retry logic exists anywhere in `src/` — not for ArangoDB queries, not for JWT verification, not at startup (a failed ArangoDB connection at startup is fatal; see [Troubleshooting](./troubleshooting.md)). There is no circuit breaker, backoff, or reconnect logic for the ArangoDB connection after the initial bootstrap in `arangodb.js` — if the database becomes unreachable *after* successful startup, individual request handlers will simply have their `fastify.db.query(...)`/`collection.*` calls reject, which is then caught by that route's own `try/catch` (producing a generic `400` or `500` per the table above, with the real error in the log) rather than by any dedicated reconnection mechanism.

## Related pages

- [Data Flow](./data-flow.md) — where in the request lifecycle each error type is produced.
- [Security](./security.md) — the auth-specific `401` responses, handled separately in `src/plugins/auth.js`.
- [API Reference](./api-reference.md) — endpoint-specific status codes.
