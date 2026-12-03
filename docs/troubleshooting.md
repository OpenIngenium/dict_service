# Troubleshooting

[← Back to DeepWiki Home](./README.md)

This page lists failure modes that can be established directly from the implementation, configuration, or existing documentation. It intentionally does not include speculative "common problems" that aren't grounded in the code.

## Server won't start: "Secret must be provided for auth plugin"

**Cause:** `PUBLIC_PEM` is unset (or empty) when `src/server.js` registers `authPlugin` (`src/plugins/auth.js`). The plugin throws synchronously during registration, which aborts `fastify.listen()` in `src/app.js`, which logs the error and calls `process.exit(1)`.

**Fix:** set `PUBLIC_PEM` in your environment or `.env` file to a PEM-encoded public key (see [Configuration](./configuration.md)). This is documented as required in the root [`README.md`](../README.md#configuration) as well.

## Server won't start: "Failed to connect to ArangoDB: ..."

**Cause:** `src/plugins/arangodb.js` wraps its entire bootstrap sequence (listing/creating the database, ensuring collections, ensuring indexes, syncing built-in steps) in a `try/catch` that re-throws any failure with this message prefix. Common underlying causes based on what the code actually does at each step: `ARANGO_URL` unreachable, invalid `ARANGO_USERNAME`/`ARANGO_PASSWORD`, or the ArangoDB user lacking permission to create the database/collections/indexes.

**Fix:** verify ArangoDB is running and reachable at `ARANGO_URL`, and that the credentials in your environment/`.env` are correct and have sufficient privileges. The README's Quick Start suggests `docker run -p 8529:8529 -e ARANGO_ROOT_PASSWORD=your_password arangodb/arangodb:latest` for a local instance.

## Every authenticated request returns 401

Two distinct causes produce a `401` from `src/plugins/auth.js`, distinguishable by the response `message`:

- `"Missing or invalid Authorization header"` — the `Authorization` header is absent, or doesn't start with `bearer ` (case-insensitive). Check that the header is present and correctly formatted: `Authorization: Bearer <token>`.
- `"Invalid or expired token"` — `jwt.verify(token, PUBLIC_PEM, { algorithms: ['RS256'] })` threw. This covers an expired token, a signature that doesn't match `PUBLIC_PEM`, a token not signed with RS256 (e.g. an HS256 test token), or a malformed token. Confirm the token was signed with RS256 using the private key corresponding to the `PUBLIC_PEM` configured on this service, and that it hasn't expired.

Note that `GET /api/v4/health` is the only endpoint that never requires authentication — if it also fails, the problem is not auth-related (see startup failure modes above).

## A request returns 403 "user does not have the permission"

The token is valid but its `scopes` claim lacks the scope the endpoint needs: `basic` for reads (every `GET`, the `bulk_query` lookups and `POST /vnv/vis/bulk`), `config_mgmt` for every other `POST`/`PATCH`/`DELETE` (see [Security](./security.md#authorization)). Give the user a role with that scope in auth-service, then log in again (a refreshed token keeps its old scopes). Loader scripts using a personal token need `config_mgmt` too.

## An error message says "contact an administrator with reference …"

The request hit an unexpected (usually database) error. The real error is not sent to the caller; it is in the service log under that reference, which is the request id (`reqId` and `reference` fields of the `Failed to <action>` log entry). Search the logs for it. See [Error Handling](./error-handling.md).

## Docker build fails to pull the base image

**Cause:** `Dockerfile`'s `FROM` line pulls `node:24.22.1-alpine` from Docker Hub. If your build environment cannot reach Docker Hub, the build will fail to pull the base image.

**Fix:** ensure your build environment has network access to Docker Hub, or substitute an equivalent locally-mirrored Node 24 Alpine image if building in a restricted network context (this substitution is not something the repository documents — it would be a local workaround, not a supported configuration).

## `npm run test:coverage` fails even though tests pass

**Cause:** `jest.config.cjs` enforces coverage thresholds (`branches: 90, functions: 98, statements: 99, lines: 99` — see [Testing](./testing.md)) globally across everything matched by `collectCoverageFrom: ['src/**/*.js', ...]`. Jest fails the process if any metric falls below its threshold, independent of whether individual assertions passed.

**Fix:** add tests covering the newly-introduced (or previously untested) branches/lines/functions in `src/`. This is also what GitHub Actions' `test` job runs (see [CI/CD](./ci-cd.md)), so an untested branch will fail CI even if it's correct code.

## A `PATCH` to a built-in step's display fields "reverts" after a restart

**Cause:** this is expected behavior, not a bug in the sense of unintended code — `src/plugins/arangodb.js` re-syncs every `step_palette` document that has a `step_type` against `src/config/seed_builtin_steps.js` on **every** startup, overwriting `step_display_name`, `palette_category`, `enable_disable`, `comp`, `category`, `path`, and `is_nestable` back to the seed file's values (see [Data Flow § 4](./data-flow.md#4-built-in-step-reconciliation-startup-time-not-request-time)).

**Fix:** to persist a change to a built-in step, edit `src/config/seed_builtin_steps.js` itself and redeploy/restart, rather than relying on `PATCH /step_palette/built_in/:step_type` surviving a restart.

## Deleting a custom script returns 409 Conflict

**Cause:** `DELETE /custom_scripts/:script_id` in `src/routes/customScript.js` checks whether any `step_palette` document has `step_id == script_id` and refuses to delete if so (referential-integrity guard) — see [API Reference § Custom Scripts](./api-reference.md#custom-scripts--srcroutescustomscriptjs).

**Fix:** delete the corresponding `step_palette` custom step first (`DELETE /step_palette/custom/:step_id`), then delete the script.

## Unknowns not established by this repository

- How (or whether) `openapi.yaml` is regenerated when route schemas change — no script or CI step does this (see [Repository Structure](./repository-structure.md)).
- Whether/how the Docker image built by CI is published to a registry or deployed anywhere — not present in this repository's configuration.
- The intended effect of `LOG_LEVEL`, since it is exported from `src/config/env.js` but not wired into the Pino logger configuration in `src/server.js` (see [Configuration](./configuration.md)).

## Related pages

- [Configuration](./configuration.md), [Security](./security.md), [Error Handling](./error-handling.md), [CI/CD](./ci-cd.md) for the underlying mechanics behind each item above.
