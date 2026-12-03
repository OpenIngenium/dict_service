# API Reference

[← Back to DeepWiki Home](./README.md)

All endpoints are mounted under `/api/v4` (see `src/server.js`). Full request/response JSON Schemas are authoritative in `src/schemas/*.js` and rendered live at `/api-docs` (Swagger UI) or `/api-docs/json` (raw spec); a static export also exists at [`openapi.yaml`](../openapi.yaml) (see the caveat in [Repository Structure](./repository-structure.md#directory-relationships) about its freshness). This page summarizes behavior that isn't obvious from the schema alone — business rules, side effects, and status codes actually implemented in `src/routes/`.

**Authentication and scopes:** every endpoint below requires `Authorization: Bearer <jwt>` (RS256) **except** `GET /api/v4/health`. The token must also carry the endpoint's scope:
- **`basic`** for reads: every `GET`, the `POST .../bulk_query` lookups and `POST /vnv/vis/bulk`;
- **`config_mgmt`** for writes: every other `POST`, `PATCH` and `DELETE`.

No token or an invalid one gets `401`; a missing scope gets `403 { message: 'user does not have the permission' }`. The scope is also listed in each operation's `security` block in Swagger and `openapi.yaml`. See [Security](./security.md).

**Errors:** unexpected (database) failures return a generic `400` or `500` whose message ends with `reference <request id>`; the real error is in the server log under that id. See [Error Handling](./error-handling.md).

**List-endpoint conventions**, implemented consistently across resources that support listing:
- `limit` / `offset` — pagination (AQL `LIMIT @offset, @limit`).
- `sort` (`asc`/`desc` or `ASC`/`DESC` depending on endpoint) — combined with `sort_by` where offered.
- `wild` (boolean) — when true, filters use `CONTAINS(LOWER(TO_STRING(doc.field)), LOWER(@value))` (substring, case-insensitive); when false, filters use exact equality (`doc.field == @value`).
- `x-total-count` response header — total matching rows before `LIMIT` was applied, sourced from AQL's `fullCount` option (or, in `stepPalette.js`'s custom-step listing, a separate `COLLECT WITH COUNT INTO total` query).

## Health — `src/routes/health.js`

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/api/v4/health` | none | Returns `{ "status": "OK" }`. The only unauthenticated route in the service. |

## Dictionary — `src/routes/dictionary.js`

Backed by the `dictionary` collection.

| Method | Path | Notes |
|---|---|---|
| POST | `/dictionaries/:dictionary_type/versions` | Body: `{ dictionary_description?, dictionary_version, state }`. Pre-checks for an existing `(dictionary_type, dictionary_version)` pair and returns **409** if found; otherwise inserts with `creation_date: DATE_ISO8601(DATE_NOW())` and returns the new document under `{ dictionary_info }`. |
| GET | `/dictionaries/:dictionary_type/versions` | Query: `sort`, `limit`, `offset`, `state_filter`, `description_filter`, `sort_by` (`CREATION_DATE`\|`VERSION`\|`STATE`, mapped to `creation_date`/`dictionary_version`/`state` via an internal `sortFieldMap`, defaulting to `dictionary_version`). All filters are exact-match. |
| GET | `/dictionaries/:dictionary_type/versions/:dictionary_version` | 404 if not found. |
| PATCH | `/dictionaries/:dictionary_type/versions/:dictionary_version` | Partial update of `dictionary_description`/`state` only. |
| DELETE | `/dictionaries/:dictionary_type/versions/:dictionary_version` | **Cascading delete** — see below. Returns `204`. |

**Delete cascade detail:** the handler removes documents matching `dictionary_type`+`dictionary_version` from `command`, `channel`, `evr`, `mil1553`, `vnv`, and `custom_script`, *then* removes the `dictionary` document itself. `vnv` and `custom_script` documents do not actually carry `dictionary_type`/`dictionary_version` fields per their schemas (`vnvSchema.js`, `customScriptSchema.js`), so in practice this cascade step matches zero documents in those two collections — an observed implementation detail, not a documented design decision.

## Dictionary Content — `src/routes/dictionaryContent.js`

Four resource families — **commands**, **EVRs**, **channels**, **MIL-1553 variables** — all scoped under a dictionary version and following an **identical CRUD + bulk pattern**, backed by the `command`, `evr`, `channel`, and `mil1553` collections respectively.

| Resource | Base path | Natural key |
|---|---|---|
| Commands | `/dictionaries/:dictionary_type/versions/:dictionary_version/cmds` | `command_stem` |
| EVRs | `/dictionaries/:dictionary_type/versions/:dictionary_version/evrs` | `evr_id` (create-time duplicate check) / `evr_name` (get/patch/delete key) |
| Channels | `/dictionaries/:dictionary_type/versions/:dictionary_version/channels` | `channel_id` (create-time check) / `channel_name` (get/patch/delete key) |
| MIL-1553 variables | `/dictionaries/:dictionary_type/versions/:dictionary_version/mil1553` | `mil1553_name` |

For each resource family the route plugin registers:

1. **`POST <base>`** — body is an **array** of objects. Verifies the parent dictionary exists (404 if not); enriches each item with `dictionary_type`/`dictionary_version`; checks the natural key for duplicates *within that dictionary version* (409 with the list of conflicting keys if any); bulk-inserts via `collection.saveAll(items, { returnNew: true })`; returns `201` with the saved documents.
2. **`GET <base>`** — list with `sort`, `limit`, `offset`, `wild`, plus resource-specific filters (e.g. commands: `command_stem`, `ops_cat`, `command_description`; channels: `channel_name`, `description`, `ops_cat`, `derived`, `channel_id`). Sorted by the natural key field. Sets `x-total-count`.
3. **`POST <base>/bulk_query`** — body is an array of natural-key values; returns all matching documents in the dictionary version (no pagination).
4. **`GET <base>/:key`** — single document by natural key; 404 if absent.
5. **`PATCH <base>/:key`** — partial update via `collection.update(_key, body, { returnNew: true })`.
6. **`DELETE <base>/:key`** — removes by `_key`; `204` on success.

Refer to `src/schemas/dictionaryContentSchema.js` for the full object shapes — notably `command` documents carry an `arguments[]` array (each with `argument_type`, `argument_size`, `allowable_ranges[]`, `enumerations[]`, `repeat_arg`), and `channel`/`mil1553` documents support `enumerations[]` for enum-typed values.

## Verification & Validation (V&V) — `src/routes/vnv.js`

Backed by the `vnv` collection (verification items, not scoped to a dictionary).

| Method | Path | Notes |
|---|---|---|
| POST | `/vnv/vis` | Body: array of VI objects. Duplicate `vi_id` check (409). On insert, only a fixed field subset is persisted: `vi_id, vi_name, vi_owner, vi_type, vi_text, vas, vacs` (any other body fields are silently dropped). |
| GET | `/vnv/vis` | Query: `sort`, `sort_by` (any of `VI_ID`, `VI_OWNER`, `VI_NAME`, `VI_TYPE`, `VI_TEXT`, `VA_NAME`; interpolated directly into the AQL `SORT doc.${sort_by}` clause — see [Security](./security.md) for why this is worth noting), `limit`, `offset`, `wild`, plus per-field filters (`vi_id`, `vi_name`, `vi_owner`, `vi_type`, `vi_text`, `va_poc`, `vac_name`). |
| GET | `/vnv/vis/:vi_id` | 404 if absent. |
| PATCH | `/vnv/vis/:vi_id` | Partial update, no field allow-list (whole body passed to `collection.update`). |
| DELETE | `/vnv/vis/:vi_id` | `204` on success. |
| POST | `/vnv/vis/bulk` | Body: array of `vi_id`s; returns matching documents (up to 10000 per the schema's `description`). |

## Custom Scripts — `src/routes/customScript.js`

Backed by the `custom_script` collection. Represents user-authored automation scripts with typed inputs/outputs and a UI layout DSL.

| Method | Path | Notes |
|---|---|---|
| POST | `/custom_scripts` | Body: array of script objects (**without** `script_id`/`spec_hash` — server-generated). Rejects (400) duplicate `script_path` values within the request itself, and again (400) if any `script_path` already exists in the collection. For each script: `script_id = crypto.randomUUID()`; `spec_hash = sha256(JSON.stringify(script))`. Bulk-inserted via `saveAll`; returns `201`. |
| GET | `/custom_scripts` | Query: `sort`, `limit`, `offset`, `wild`, `script_path`, `script_name`, `description`, `status`. |
| GET | `/custom_scripts/:script_id` | 404 if absent. |
| PATCH | `/custom_scripts/:script_id` | Merges existing document with the patch body, **recomputes `spec_hash`** over the merged document (excluding `script_id`/`spec_hash` themselves), and — if `script_path` changed — checks for a conflicting script_path on another `script_id` (400 if found). After updating `custom_script`, it **propagates** `step_hash` (= the script's `hash` field), `step_path` (= `script_path`), and `spec_hash` into any `step_palette` document whose `step_id` equals this `script_id` (AQL `UPDATE ... WITH { step_hash, step_path, spec_hash }`). |
| DELETE | `/custom_scripts/:script_id` | **Referential-integrity guard**: if any `step_palette` document has `step_id == script_id`, returns `409 Conflict` and does **not** delete. Otherwise removes the script and returns `204`. |
| POST | `/custom_scripts/bulk_query` | Body: array of `script_id`s; returns matching documents. |

## Step Palette — `src/routes/stepPalette.js`

Backed by the `step_palette` collection, split conceptually into **built-in** steps (`step_type` field, enumerated, seeded from `src/config/seed_builtin_steps.js`) and **custom** steps (`step_id` field, referencing a `custom_script`).

### Built-in steps

| Method | Path | Notes |
|---|---|---|
| GET | `/step_palette/built_in` | Query: `step_type` (exact), `display_name` (AQL `LIKE` substring match), `enable_disable`. If `step_type` is omitted, the filter defaults to `doc.step_type != null` (i.e. "all built-ins"). |
| PATCH | `/step_palette/built_in/:step_type` | Body limited to `step_display_name`, `palette_category`, `enable_disable` (per `PaletteBuiltInStepPatch` schema — structural fields like `comp`/`category`/`path`/`is_nestable` are not patchable through this endpoint). 404 if no document has that `step_type`. |

Because `src/plugins/arangodb.js` re-syncs built-in steps from `seed_builtin_steps.js` on **every startup**, any patch made here to display fields persists only until the seed file's values are re-applied on the next restart — restarts overwrite `step_display_name`, `palette_category`, `enable_disable`, `comp`, `category`, `path`, and `is_nestable` back to the seed file's values (see `arangodb.js`'s upsert `UPDATE ... WITH @updates`).

### Custom steps

| Method | Path | Notes |
|---|---|---|
| GET | `/step_palette/custom` | Query: `sort`, `limit`, `offset`, `wild`, `display_name`. With `wild=true`, `display_name` uses `%value%` (substring); otherwise `%value` is *not* used — the code uses a prefix-oriented `LIKE` pattern for typeahead. Total count is computed via a separate `COLLECT WITH COUNT INTO total` query (not AQL `fullCount`). Every returned document is passed through `augmentCustomStep()`, which merges in the fixed fields `{ comp: 'custom-script-element', category: 'executable', path: 'custom_script_steps', is_nestable: false }`. |
| POST | `/step_palette/custom` | Body: array of `{ step_id, step_display_name?, palette_category? }`. Requires a non-empty array (400 otherwise); rejects duplicate `step_id`s within the request and any that already exist in `step_palette` (400). Requires a matching `custom_script` document for every `step_id` (400 listing missing ones); copies that script's `hash`→`step_hash`, `script_path`→`step_path`, and `spec_hash` onto the new step document. Returns `201` with `augmentCustomStep()`-augmented documents. |
| GET | `/step_palette/custom/:step_id` | 404 if absent; response is `augmentCustomStep()`-augmented. |
| PATCH | `/step_palette/custom/:step_id` | Body limited to `step_display_name`/`palette_category` (per `PaletteCustomStepPatch`); response is augmented. |
| DELETE | `/step_palette/custom/:step_id` | 404 if absent; `204` on success. |
| POST | `/step_palette/custom/bulk_query` | Body: array of `step_id`s. **Observed detail:** unlike the other custom-step endpoints, this handler returns raw documents **without** calling `augmentCustomStep()` — callers of this specific endpoint will not see the `comp`/`category`/`path`/`is_nestable` fields unless they were already persisted on the document. |

## Related pages

- [Data Flow](./data-flow.md) — end-to-end sequence diagrams for the custom-script/step-palette linkage and the dictionary delete cascade.
- [Configuration](./configuration.md) — environment variables referenced by these routes (indirectly, via `fastify.db`/`fastify.authenticate`).
- [Error Handling](./error-handling.md) — status-code and error-shape conventions used above.
