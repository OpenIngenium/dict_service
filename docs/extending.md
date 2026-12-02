# Extending the Service

[← Back to DeepWiki Home](./README.md)

This page describes extension points that exist **in the current implementation**, and the concrete steps consistent with the existing patterns in the codebase. It intentionally does not describe a plugin/extension *system* — none exists; "extending" this service means adding code following its established conventions.

## Adding a new resource (new collection + route family)

Based on the pattern shared by `dictionary.js`, `vnv.js`, and `customScript.js`:

1. **Add the collection name** to `COLLECTION_NAMES` in `src/config/env.js` so `arangodb.js` creates it at startup.
2. **Add index definitions**, if the resource needs uniqueness/lookup guarantees, to the `indexDefinitions` array in `src/plugins/arangodb.js` (see the existing entries for the shape: `{ collection, fields, unique, sparse }`).
3. **Create a schema file** under `src/schemas/` (e.g. `mySchema.js`) exporting one JSON Schema object per route, following the existing shape: `summary`, `description`, `tags`, `security: [{ bearerAuth: ['basic'] }]` for reads or `[{ bearerAuth: ['config_mgmt'] }]` for writes (omit only if the route is intentionally unauthenticated, like `health.js`), `params`/`querystring`/`body` as applicable, and a `response` map that spreads `...commonErrorResponses` from `src/schemas/shared_schemas/sharedSchemas.js`.
4. **Create a route file** under `src/routes/` exporting a default async Fastify plugin function `async function myRoutes(fastify, options) { ... }`. Obtain your collection via `fastify.db.collection('my_collection')`, and set `onRequest: [fastify.authenticate, fastify.requireScope('basic')]` on every read route (`GET` and lookup `POST`s) or `onRequest: [fastify.authenticate, fastify.requireScope('config_mgmt')]` on every write route, unless it should be public; the scope must match the schema's `security` block. In `catch` blocks for unexpected errors, use `return sendError(request, reply, error, '<action>')` from `src/utils/errorReply.js` instead of sending `error.message`. Follow the existing list-endpoint conventions (`sort`, `limit`, `offset`, `wild`, `x-total-count` header via AQL `fullCount`) for consistency — see [API Reference](./api-reference.md) for the exact pattern.
5. **Register the route plugin** in `src/server.js`, alongside the existing `fastify.register(..., { prefix: 'api/v4' })` calls.
6. **Add tests** under `tests/unit/routes/my_resource.test.js`, using `tests/unit/mocks/testHelpers.js`'s `buildTestApp`/`createMockDb`/`makeCursor` to mock `fastify.db` and drive the handler through `app.inject(...)` — mirror the structure of `tests/unit/routes/dictionary.test.js`. Given the coverage thresholds in `jest.config.cjs` (see [Testing](./testing.md)), aim to cover every branch (success, 404, 409/400, and the AQL-throws catch path). Then update the route counts and, for a lookup `POST`, the `READ_POSTS` list in `tests/unit/security.test.js`, which checks the scope of every route.
7. Consider updating `openapi.yaml` if it's expected to stay in sync — note that no automated process currently regenerates it (see [Repository Structure](./repository-structure.md)).

## Adding a new built-in step

Built-in steps are **data, not code** — add an entry to the `BUILTIN_STEPS` array in `src/config/seed_builtin_steps.js` with the required fields (`step_type`, `step_display_name`, `palette_category`, `enable_disable`, `comp`, `category`, `path`, `is_nestable`), matching the existing entries' shape. On the next server startup, `src/plugins/arangodb.js` will `INSERT` it automatically (see [Data Flow § 4](./data-flow.md#4-built-in-step-reconciliation-startup-time-not-request-time)). To rename or retire one, edit or remove its entry — the same startup sync will `UPDATE` or `REMOVE` the corresponding `step_palette` document to match.

You should also add the new `step_type` value to the `enum` list in `PaletteBuiltInStep`/`BuiltInStepType` in `src/schemas/stepPaletteSchema.js` — the seed data and the schema enum are two independently maintained lists in the current implementation; nothing enforces they stay in sync automatically.

## Adding a custom script + step palette entry (the runtime/API-driven extension path)

Unlike built-in steps, **custom scripts are the actual end-user-facing extension mechanism** for adding new automation capability without a code change or restart:

1. `POST /custom_scripts` with the script's inputs/outputs/layout spec — the server assigns `script_id` and `spec_hash`.
2. `POST /step_palette/custom` with `{ step_id: <script_id>, step_display_name, palette_category }` to make it selectable in the palette — the server copies `hash`/`script_path`/`spec_hash` from the `custom_script` document.
3. Subsequent `PATCH /custom_scripts/:script_id` calls keep the linked palette entry's hash/path fields current automatically.

See [Data Flow § 3](./data-flow.md#3-custom-script-and-step-palette-linkage) for the full lifecycle, and [API Reference § Custom Scripts](./api-reference.md#custom-scripts--srcroutescustomscriptjs) for endpoint detail.

## Contribution workflow

Per the root [`README.md`](../README.md#contributing) (no `CONTRIBUTING.md` exists in this repository):

1. Branch off `devel`.
2. Make changes; add/update tests under `tests/unit/`.
3. Run `npm test` (and `npm run test:coverage` to verify the coverage gates) before opening a PR.
4. Open a PR against `devel`; GitHub Actions CI (`.github/workflows/ci.yml`) must pass.

There is no linting/formatting step to run locally before committing, because none is configured (see [Development](./development.md)) — code review is the only style-consistency mechanism currently in place.

## Related pages

- [Core Components](./core-components.md) — the exact shape of existing plugins/routes/schemas to follow.
- [Testing](./testing.md) — the fixtures and coverage bar new tests must meet.
- [CI/CD](./ci-cd.md) — what must pass before a change is merged.
