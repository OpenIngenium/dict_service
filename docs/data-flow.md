# Data Flow

[← Back to DeepWiki Home](./README.md)

This page traces complete workflows through the implementation, from an incoming request to persisted state (or vice versa). For the process-startup sequence, see [Architecture](./architecture.md#startup-sequence).

## 1. Generic request lifecycle

Every authenticated request follows the same path through Fastify's lifecycle hooks:

```mermaid
sequenceDiagram
    participant C as Client
    participant F as Fastify router
    participant A as onRequest: authenticate + requireScope
    participant V as ajv (schema validation)
    participant H as Route handler (src/routes/*.js)
    participant DB as ArangoDB (fastify.db)
    participant EH as Global error handler (src/server.js)

    C->>F: HTTP request + Authorization Bearer token
    F->>A: run onRequest hooks (skipped only for GET /api/v4/health)
    A->>A: jwt.verify(token, PUBLIC_PEM, RS256 only)
    alt token missing/invalid/expired/not RS256
        A-->>C: 401 { message }
    else scope missing (basic for reads, config_mgmt for writes)
        A-->>C: 403 { message: 'user does not have the permission' }
    else token valid and scope present
        A->>V: request.user = decoded payload; continue
        V->>V: validate params / querystring / body against route schema
        alt validation fails
            V->>EH: throws with error.validation set
            EH-->>C: 400 { error: 'Validation Error', message, details }
        else validation passes
            V->>H: continue
            H->>DB: AQL query() or collection.byExample/save/update/remove
            alt handler catches an error itself
                H-->>C: 404/409 with a specific message, or a generic 400/500 with a reference (sendError; real error logged)
            else handler throws / lets it propagate
                H->>EH: uncaught error
                EH-->>C: statusCode from error.statusCode (default 500) + formatted body
            end
            DB-->>H: documents / cursor
            H-->>C: 200/201/204 JSON body (+ x-total-count on list endpoints)
        end
    end
```

Authentication and the scope check run in `onRequest`, **before** the body is parsed or validated, so a caller without the scope never reaches validation or the handler.

Key point: **most route handlers wrap their logic in `try/catch` and format their own error responses** (unexpected errors go through `sendError`, which logs the real error and sends a generic message with a reference), so the *global* error handler in `src/server.js` is reached only for errors the handler doesn't catch itself — e.g. schema validation failures (which occur before the handler runs) or truly unexpected exceptions. See [Error Handling](./error-handling.md) for the full breakdown of which routes use which pattern.

## 2. Building a dictionary and its content

This is the primary domain workflow: a dictionary version must exist before content can be added to it.

```text
POST /dictionaries/{type}/versions            → create dictionary version (409 if (type, version) already exists)
POST /dictionaries/{type}/versions/{v}/cmds    → bulk-create commands   (404 if dictionary missing; 409 on duplicate command_stem)
POST /dictionaries/{type}/versions/{v}/evrs    → bulk-create EVRs       (404 if dictionary missing; 409 on duplicate evr_id)
POST /dictionaries/{type}/versions/{v}/channels→ bulk-create channels   (404 if dictionary missing; 409 on duplicate channel_id)
POST /dictionaries/{type}/versions/{v}/mil1553 → bulk-create MIL-1553   (404 if dictionary missing; 409 on duplicate mil1553_name)
GET  /dictionaries/{type}/versions/{v}/cmds?...→ paginated list with x-total-count header
```

Every content-creation handler in `src/routes/dictionaryContent.js` independently re-verifies the parent dictionary exists (`dictionaryCollection.byExample({ dictionary_type, dictionary_version })`) before inserting — there is no foreign-key constraint in ArangoDB enforcing this; it is purely application-level.

### Dictionary deletion cascade

```mermaid
flowchart TD
    Req[DELETE /dictionaries/:type/versions/:version] --> Check{dictionary doc exists?}
    Check -- no --> NotFound[404]
    Check -- yes --> Cmd["REMOVE matching docs in command"]
    Check -- yes --> Evr["REMOVE matching docs in evr"]
    Check -- yes --> Chan["REMOVE matching docs in channel"]
    Check -- yes --> Mil["REMOVE matching docs in mil1553"]
    Check -- yes --> Vnv["REMOVE matching docs in vnv (no-op: vnv has no dictionary_type/version fields)"]
    Check -- yes --> Script["REMOVE matching docs in custom_script (no-op: same reason)"]
    Cmd --> Final[REMOVE the dictionary document itself]
    Evr --> Final
    Chan --> Final
    Mil --> Final
    Vnv --> Final
    Script --> Final
    Final --> Done[204 No Content]
```

## 3. Custom script and step palette linkage

Custom scripts and their corresponding palette entries are two separate documents in two separate collections (`custom_script` and `step_palette`) that are kept consistent by application code, not by a database-level relationship:

```mermaid
flowchart LR
    subgraph Create
        A["POST /custom_scripts\n(generates script_id, spec_hash)"] --> B[("custom_script\ndoc: script_id, hash, script_path, spec_hash")]
        B --> C["POST /step_palette/custom\n{step_id = script_id}"]
        C -->|"looks up custom_script by script_id;\ncopies hash→step_hash, script_path→step_path, spec_hash"| D[("step_palette\ndoc: step_id, step_hash, step_path, spec_hash")]
    end
    subgraph Update
        E["PATCH /custom_scripts/:script_id\n(recomputes spec_hash)"] --> B
        E -->|"AQL UPDATE step_palette WHERE step_id == script_id"| D
    end
    subgraph Delete
        F["DELETE /custom_scripts/:script_id"] -->|"blocked (409) if any step_palette.step_id == script_id"| D
    end
```

Consequences of this design (all observed in `src/routes/customScript.js` and `src/routes/stepPalette.js`):

- A `custom_script` **must be created before** it can be registered as a `step_palette` custom step (`POST /step_palette/custom` returns 400 for any `step_id` without a matching `custom_script`).
- Editing a script's `script_path` or regenerating its `hash` and then `PATCH`ing it automatically keeps any linked palette entry's `step_path`/`step_hash`/`spec_hash` current — **but only for palette entries that already exist**; if the script is edited before ever being registered as a step, there is nothing to propagate to.
- A script **cannot be deleted** while any palette entry still references it — the palette entry must be deleted first (`DELETE /step_palette/custom/:step_id`), then the script.

## 4. Built-in step reconciliation (startup-time, not request-time)

Unlike custom steps, built-in steps are not created via the HTTP API — they are reconciled from `src/config/seed_builtin_steps.js` every time the process starts (see [Architecture](./architecture.md#startup-sequence) and [Core Components](./core-components.md#srcpluginsarangodbjs--database-plugin)):

```text
seed_builtin_steps.js (BUILTIN_STEPS)
  → arangodb.js reads existing step_palette docs where step_type != null
  → for each seed entry: UPDATE if step_type exists, else INSERT
  → for each existing built-in doc whose step_type is absent from BUILTIN_STEPS: REMOVE
  → log summary (added/updated/removed/skipped)
```

The only supported way to change built-in step definitions is to edit the seed file and restart the process (see [Extending the Service](./extending.md)); the `PATCH /step_palette/built_in/:step_type` endpoint's changes to display fields are overwritten on the next restart.

## Related pages

- [API Reference](./api-reference.md) — per-endpoint request/response detail referenced above.
- [Error Handling](./error-handling.md) — how each stage of the lifecycle diagram formats failures.
- [Security](./security.md) — the authentication step in the lifecycle diagram.
