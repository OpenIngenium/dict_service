# Project Config Service — DeepWiki

Technical knowledge base for the **Project Config Service** (`project_config_service`), the Ingenium system of record for project configuration data. This wiki complements the top-level [`README.md`](../README.md): the README tells you *whether to use this project and how to start it*; this wiki explains *how it actually works and how to develop or extend it*.

> **Scope note:** All statements below are derived directly from the source in this repository (primarily `src/`, `tests/`, `.github/workflows/ci.yml`, `Dockerfile`, `package.json`). Where the repository does not document something (e.g. rationale for a design choice, external deployment targets), this wiki says so explicitly rather than guessing.

## What this service is

A [Fastify](https://fastify.dev/) REST API, versioned at `/api/v4`, that stores and serves Ingenium project configuration data in [ArangoDB](https://www.arangodb.com/):

- **Dictionaries** — flight/SSE dictionary versions and lifecycle state (`src/routes/dictionary.js`).
- **Dictionary content** — commands, EVRs, telemetry channels, and MIL-1553 variables scoped to a dictionary version (`src/routes/dictionaryContent.js`).
- **V&V items** — verification items and their linked verification activities/collections (`src/routes/vnv.js`).
- **Custom scripts** — script definitions with input/output/layout specs used to power procedure automation (`src/routes/customScript.js`).
- **Step palette** — built-in and custom step definitions consumed by procedure-building tools (`src/routes/stepPalette.js`).

The process entry point is `src/app.js`, which starts the Fastify instance exported by `src/server.js`.

## High-level architecture

```mermaid
flowchart TD
    Client[API Client] -->|HTTP + JWT Bearer token| Fastify["Fastify instance (src/server.js)"]
    Fastify --> SwaggerUI["/api-docs (Swagger UI + JSON spec)"]
    Fastify --> AuthPlugin["Auth plugin (src/plugins/auth.js)\ndecorates fastify.authenticate + requireScope"]
    AuthPlugin -->|onRequest on every route except /health: RS256 token + basic or config_mgmt| RoutePlugins
    RoutePlugins["Route plugins (src/routes/*.js)"] -->|schema option| Schemas["JSON Schemas (src/schemas/*.js)"]
    RoutePlugins -->|fastify.db| ArangoPlugin["ArangoDB plugin (src/plugins/arangodb.js)\ndecorates fastify.db"]
    ArangoPlugin --> ArangoDB[(ArangoDB)]
    ArangoPlugin -->|seeds on startup| SeedFile["src/config/seed_builtin_steps.js"]
```

Key technologies (from `package.json`): Fastify 5, `@fastify/swagger` + `@fastify/swagger-ui`, `arangojs` (ArangoDB driver), `jsonwebtoken`, `pino`/`pino-pretty` (logging), `dotenv` (config loading). Tests use `jest` run under `node --experimental-vm-modules` because the project is pure ESM (`"type": "module"` in `package.json`).

## Navigation

| Page | Answers |
|---|---|
| [Repository Structure](./repository-structure.md) | What lives where, and how do the directories depend on each other? |
| [Architecture](./architecture.md) | How does the process start up, and what are the major runtime components? |
| [Core Components](./core-components.md) | What does each file/module actually do, in detail? |
| [API Reference](./api-reference.md) | What are the routes, request/response shapes, and business rules per resource? |
| [Data Flow](./data-flow.md) | How does a request (or the startup sequence) actually flow through the system end-to-end? |
| [Configuration](./configuration.md) | What environment variables exist, what are their defaults, and how are they loaded? |
| [Development](./development.md) | How do I run this locally and iterate on it? |
| [Testing](./testing.md) | How is the test suite structured, and what do the coverage gates enforce? |
| [CI/CD](./ci-cd.md) | What does the GitHub Actions workflow actually do? |
| [Security](./security.md) | How is authentication implemented, and what are its actual boundaries? |
| [Error Handling](./error-handling.md) | How are errors produced, formatted, and logged? |
| [Extending the Service](./extending.md) | How do I safely add a new resource, built-in step, or test? |
| [Troubleshooting](./troubleshooting.md) | What startup/runtime failures are documented in the implementation? |

## Terminology used throughout this wiki

To stay consistent with the codebase, this wiki always uses:

- **Route plugin** — a Fastify plugin file under `src/routes/` (e.g. `dictionaryRoutes`, `stepPaletteRoutes`).
- **Collection** — an ArangoDB collection, named exactly as in `COLLECTION_NAMES` (`src/config/env.js`): `dictionary`, `command`, `channel`, `evr`, `mil1553`, `vnv`, `custom_script`, `step_palette`.
- **Built-in step** vs **custom step** — both live in the single `step_palette` collection; a document is treated as a *built-in step* if it has a `step_type` field (enumerated, seeded from `src/config/seed_builtin_steps.js`), and as a *custom step* if it has a `step_id` field (referencing a `custom_script` document).
- **`fastify.db`** — the decorator added by `src/plugins/arangodb.js`, exposing the `arangojs` `Database` handle for the configured database.
- **`fastify.authenticate`** — the decorator added by `src/plugins/auth.js`, used as a route `onRequest` hook to enforce JWT (RS256) verification.
- **`fastify.requireScope(scope)`** — the decorator added by `src/plugins/auth.js` that returns `403` unless the token carries `scope` (`basic` for reads, `config_mgmt` for writes).
