# Security

[← Back to DeepWiki Home](./README.md)

This page documents security-relevant implementation details **as observed in the code**. It does not assert that the service is secure — only what mechanisms exist, where, and what their actual boundaries are.

## Authentication

- **Mechanism:** JWT bearer tokens, verified (not issued) by `src/plugins/auth.js` using the [`jsonwebtoken`](https://www.npmjs.com/package/jsonwebtoken) package's `jwt.verify(token, secret)`, where `secret` is the `PUBLIC_PEM` environment variable (a PEM-encoded public key — see [Configuration](./configuration.md)).
- **Enforcement point:** every route file except `src/routes/health.js` sets `preHandler: fastify.authenticate` on every route it registers. There is no global/`onRequest` hook that enforces this — it is applied **per-route, per-file**, meaning a new route added to an existing file without `preHandler: fastify.authenticate` would silently be unauthenticated. This is a structural fact worth checking when adding routes (see [Extending the Service](./extending.md)).
- **Token extraction:** `Authorization` header must start with `bearer ` (case-insensitive prefix check via `.toLowerCase().startsWith('bearer ')`); the token is `authHeader.slice(7)`.
- **Failure responses:** `401 { message: 'Missing or invalid Authorization header' }` if the header is absent/malformed; `401 { message: 'Invalid or expired token' }` if `jwt.verify` throws (bad signature, expired, malformed token, etc.).
- **On success:** the decoded payload is attached to `request.user`. **No route handler currently reads `request.user`** — there is no role/claim-based authorization built on top of it in this repository.
- **Algorithm restriction:** `jwt.verify(token, secret)` is called **without an explicit `algorithms` option**. `jsonwebtoken` infers the algorithm from the token header by default in this call form. The repository does not configure an explicit allow-list (e.g. restricting to `RS256`). This is an **observed implementation detail**, not a claim about exploitability — evaluate it against your specific `jsonwebtoken` version and threat model if this matters for your deployment.
- **Token issuance:** out of scope for this service entirely — per the README and the code, this service only verifies tokens presented to it; nothing in `src/` issues, refreshes, or revokes tokens.

## Authorization

No authorization layer exists beyond "does the JWT verify." Specifically:

- No role, scope, or permission checks appear anywhere in `src/routes/`.
- `403 Forbidden` is defined in `src/schemas/shared_schemas/sharedSchemas.js` (`forbiddenErrorSchema`) and included in `commonErrorResponses` for every route's documented responses, but **no handler ever returns it** — it is documented in Swagger as a theoretical possibility that the current implementation does not produce.
- Any holder of a JWT that verifies against `PUBLIC_PEM` can perform any operation on any resource exposed by this API.

## Secrets handling

- `PUBLIC_PEM`, `ARANGO_USERNAME`, `ARANGO_PASSWORD` are supplied via environment variables / `.env` (see [Configuration](./configuration.md)); `.env` is excluded from git (`.gitignore`) and from the Docker build context (`.dockerignore`).
- No secret is hard-coded in `src/`.
- No vault/secret-manager integration exists in this repository — secrets are expected to be provided by whatever runs the process (shell env, Docker `-e`, or the orchestration platform used, which is out of this repository's scope — see [CI/CD](./ci-cd.md)).

## Input validation

Every route's `body`/`params`/`querystring` is validated against a JSON Schema (`src/schemas/*.js`) by Fastify's built-in `ajv` integration before the handler runs. This is the primary defense against malformed input. Validation failures produce a `400` with a structured `details` array (see [Error Handling](./error-handling.md)).

One notable exception worth flagging: `src/routes/vnv.js`'s `GET /vnv/vis` handler builds its AQL `SORT` clause using `sort_by` interpolated directly into the query string (`` `SORT doc.${sort_by} ...` ``), and `src/routes/dictionary.js`'s `GET .../versions` similarly maps `sort_by` through a fixed lookup object (`sortFieldMap`) before interpolation. The `vnv.js` schema constrains `sort_by` to a fixed enum (`VI_ID`, `VI_OWNER`, `VI_NAME`, `VI_TYPE`, `VI_TEXT`, `VA_NAME`) via `getVerificationItemsSchema`'s `querystring` definition, which — as long as ajv validation runs before the handler, which it does — limits the actual values that reach the AQL string. This is an observed pattern (schema-enum-constrained string interpolation into AQL), not a demonstrated vulnerability; it's called out here because it is a departure from the parameterized-bind-variable pattern used everywhere else in the codebase (e.g. `FILTER doc.field == @field` with `bindVars`).

## Transport & network security

Nothing in `src/` configures TLS termination, CORS, rate limiting, or a Content-Security-Policy. Specifically:

- No `@fastify/cors` or equivalent plugin is registered — cross-origin behavior is whatever the browser's same-origin policy dictates by default (i.e., no explicit CORS headers are added).
- No rate-limiting plugin (`@fastify/rate-limit` or similar) is present.
- Swagger UI is registered with `staticCSP: false`, meaning Fastify does **not** set a `Content-Security-Policy` header for the `/api-docs` UI (`transformStaticCSP: (header) => header` is a pass-through no-op given `staticCSP: false`).
- TLS/HTTPS termination is not configured in `src/server.js` (`fastify.listen({ port, host })` with no `https` options) — if TLS is used in a given deployment, it is provided by something outside this repository (e.g. a reverse proxy), which is **not documented here**.

## Data validation vs. business-rule enforcement

Uniqueness constraints (e.g. one `dictionary_type`+`dictionary_version` pair, one `command_stem` per dictionary version) are enforced both by application-level pre-check queries in the route handlers **and** by unique persistent indexes created in `src/plugins/arangodb.js` (see [Core Components](./core-components.md#srcpluginsarangodbjs--database-plugin)) — the index is the actual data-integrity backstop; the pre-check query exists mainly to produce a friendlier `409` response instead of surfacing a raw ArangoDB unique-constraint error.

## Related pages

- [Configuration](./configuration.md) — where secrets and `PUBLIC_PEM` come from.
- [Error Handling](./error-handling.md) — how validation and auth failures are formatted.
- [API Reference](./api-reference.md) — per-endpoint auth requirements.
