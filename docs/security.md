# Security

[← Back to DeepWiki Home](./README.md)

This page documents security-relevant implementation details **as observed in the code**. It does not assert that the service is secure — only what mechanisms exist, where, and what their actual boundaries are.

## Authentication

- **Mechanism:** JWT bearer tokens, verified (not issued) by `src/plugins/auth.js` using the [`jsonwebtoken`](https://www.npmjs.com/package/jsonwebtoken) package's `jwt.verify(token, secret, { algorithms: ['RS256'] })`, where `secret` is the `PUBLIC_PEM` environment variable (a PEM-encoded public key — see [Configuration](./configuration.md)).
- **Algorithm restriction:** only **RS256** is accepted (the algorithm auth-service and ingenium-lib sign with). A token with any other `alg` — including an HS256 token signed with the public key as a shared secret — is rejected with `401`.
- **Enforcement point:** every route file except `src/routes/health.js` sets `onRequest: [fastify.authenticate, fastify.requireScope('<scope>')]` on every route it registers. The checks run in `onRequest`, before the body is parsed or validated, so a caller without the scope gets `401`/`403` and never reaches validation or the handler. They are applied **per route**: a new route must add both (see [Extending the Service](./extending.md)); `tests/unit/security.test.js` fails if any route other than `/health` is missing them.
- **Token extraction:** `Authorization` header must start with `bearer ` (case-insensitive prefix check via `.toLowerCase().startsWith('bearer ')`); the token is `authHeader.slice(7)`.
- **Failure responses:** `401 { message: 'Missing or invalid Authorization header' }` if the header is absent/malformed; `401 { message: 'Invalid or expired token' }` if `jwt.verify` throws (bad signature, expired, wrong algorithm, malformed token, etc.).
- **On success:** the decoded payload is attached to `request.user`; `requireScope` reads `request.user.scopes`.
- **Not checked yet:** token revocation (the auth-service logout blacklist / `jti`) and `iss`/`aud`. Both wait on auth-service changes.
- **Token issuance:** out of scope for this service entirely — per the README and the code, this service only verifies tokens presented to it; nothing in `src/` issues, refreshes, or revokes tokens.

## Authorization

Every route except `GET /api/v4/health` requires a scope from the token's `scopes` claim (`fastify.requireScope` in `src/plugins/auth.js`):

| Routes | Required scope |
|---|---|
| Reads: every `GET`, the six `POST .../bulk_query` lookups and `POST /vnv/vis/bulk` (24 routes) | `basic` |
| Writes: every other `POST`, `PATCH` and `DELETE` (25 routes) — dictionary versions and their content, V&V items, custom scripts, built-in step enable/disable, custom palette steps | `config_mgmt` |
| `GET /api/v4/health` | none |

- Scopes may be `{ scope, venue_group_id }` objects (auth-service tokens) or plain strings (ingenium-lib tokens); both are accepted. `venue_group_id` is not used here.
- A missing scope, or a token without a `scopes` claim, gets `403 { message: 'user does not have the permission' }`.
- `config_mgmt` alone is enough for a write; it does not also need `basic`.
- The required scope is also documented in each route schema (`security: [{ bearerAuth: ['<scope>'] }]`), so Swagger shows it.
- Not enforced here: dictionary lifecycle rules (which `state` transitions are allowed, or blocking the delete of a RELEASED or in-use version). Any `config_mgmt` holder may change any state or delete any version, and deleting a version still removes all of its content, V&V items and custom scripts.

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
