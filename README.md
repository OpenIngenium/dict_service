# Project Config Service

[![CI](https://github.com/OpenIngenium/dict_service/actions/workflows/ci.yml/badge.svg)](https://github.com/OpenIngenium/dict_service/actions/workflows/ci.yml)
[![Node.js](https://img.shields.io/badge/node-%3E%3D24-brightgreen)](https://nodejs.org)
[![License: Apache 2.0](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](https://www.apache.org/licenses/LICENSE-2.0)

A [Fastify](https://fastify.dev/)-based REST API for managing Ingenium project configuration data — dictionaries, dictionary content, verification & validation (V&V) items, custom scripts, and step-palette definitions — backed by [ArangoDB](https://www.arangodb.com/).

> **Looking for implementation-level detail?** See the [DeepWiki](./docs/README.md) for architecture diagrams, data flow, per-route business rules, and extension guides. This README covers what the service does and how to get it running; the DeepWiki covers how it actually works internally.

## Table of Contents

- [Overview](#overview)
- [Features](#features)
- [Prerequisites](#prerequisites)
- [Installation](#installation)
- [Quick Start](#quick-start)
- [Usage](#usage)
- [Configuration](#configuration)
- [Project Structure](#project-structure)
- [Development](#development)
- [Testing & CI](#testing--ci)
- [Documentation](#documentation)
- [Docker](#docker)
- [Contributing](#contributing)
- [License](#license)

## Overview

The Project Config Service is the system of record for Ingenium project configuration. It exposes a versioned REST API (`/api/v4`) for creating and querying:

- **Dictionaries** — flight/SSE dictionary versions and their lifecycle state.
- **Dictionary content** — commands, EVRs, telemetry channels, and MIL-1553 variables scoped to a dictionary version.
- **V&V items** — verification items (VIs) and their associated activities/criteria.
- **Custom scripts** — script definitions with input/output schemas, used to power procedure automation.
- **Step palette** — built-in and custom step definitions available to procedure-building tools.

All persistent state lives in ArangoDB. On startup, the service ensures the target database and collections exist, creates unique indexes for data integrity, and syncs the `step_palette` collection's built-in entries against `src/config/seed_builtin_steps.js` (adding, updating, or removing built-in steps to match the seed file). See `src/plugins/arangodb.js`.

## Features

- **REST API over Fastify** with JSON Schema request/response validation (`src/schemas/`).
- **Interactive API docs** via `@fastify/swagger` + `@fastify/swagger-ui`, served at `/api-docs`.
- **JWT bearer authentication (RS256) and scope checks** on every route except `/api/v4/health`: reads need `basic`, writes need `config_mgmt` (`src/plugins/auth.js`).
- **ArangoDB-backed persistence** with automatic database/collection/index bootstrap (`src/plugins/arangodb.js`).
- **Automatic built-in step seeding** for the step palette, kept in sync with `src/config/seed_builtin_steps.js` on every startup.
- **Consistent list-endpoint conventions**: pagination (`limit`/`offset`), sorting (`sort`), field filters, wildcard/fuzzy search (`wild`), and an `x-total-count` response header.
- **Bulk operations**: bulk create and bulk-query-by-ID endpoints for dictionary content, V&V items, custom scripts, and step-palette entries.
- **Structured logging** via Pino, with pretty-printed output in development.

## Prerequisites

- **Node.js 24+** (the repository pins `24.22.1` via `.nvmrc`; `package.json#engines.node` requires `>=24`)
- **npm**
- **ArangoDB** (local or remote instance)

## Installation

```bash
git clone https://github.com/OpenIngenium/dict_service.git
cd dict_service

nvm use          # optional: selects Node 24.22.1 from .nvmrc
npm install
```

## Quick Start

1. **Configure environment variables.** Create a `.env` file in the repository root:

   ```env
   # Server
   APP_PORT=5000
   APP_HOST=0.0.0.0
   NODE_ENV=development
   LOG_LEVEL=info

   # ArangoDB
   ARANGO_URL=http://localhost:8529
   ARANGO_DB_NAME=project_config
   ARANGO_USERNAME=root
   ARANGO_PASSWORD=your_password

   # JWT verification (PEM-encoded public key used to verify incoming bearer tokens)
   PUBLIC_PEM=your_public_pem_key
   ```

2. **Start ArangoDB** (if you don't already have one running):

   ```bash
   docker run -p 8529:8529 -e ARANGO_ROOT_PASSWORD=your_password arangodb/arangodb:latest
   ```

3. **Run the service** (auto-reload via `nodemon`):

   ```bash
   npm run dev
   ```

4. **Verify it's up** — the health endpoint requires no authentication:

   ```bash
   curl http://localhost:5000/api/v4/health
   ```

   ```json
   { "status": "OK" }
   ```

5. **Open the interactive API docs** at `http://localhost:5000/api-docs`.

## Usage

### Authentication

Every endpoint except `GET /api/v4/health` requires an **RS256** JWT bearer token. The token is verified with the public key supplied via the `PUBLIC_PEM` environment variable (`src/plugins/auth.js`); this service verifies tokens, it does not issue them.

```bash
curl -H "Authorization: Bearer <your_jwt_token>" \
  http://localhost:5000/api/v4/dictionaries/flight/versions
```

The token's `scopes` claim must also contain the scope the endpoint needs:

| Endpoints | Required scope |
|---|---|
| Reads: every `GET`, the `POST .../bulk_query` lookups and `POST /vnv/vis/bulk` | `basic` |
| Writes: every other `POST`, `PATCH` and `DELETE` | `config_mgmt` |

Missing, invalid, expired or non-RS256 tokens receive a `401`; a token without the required scope receives a `403`. See [Security](./docs/security.md).

Unexpected (database) errors are logged in full on the server; the caller gets a generic message with a hint and a reference id to quote to an administrator (see [Error Handling](./docs/error-handling.md)).

### Core resources

All resources live under the `/api/v4` prefix. Aside from the health check, each follows the same CRUD conventions — list/create (bulk), get-by-id, update, delete, and (where noted) bulk-query-by-id:

| Resource | Base path |
|---|---|
| Health | `/api/v4/health` |
| Dictionary versions | `/api/v4/dictionaries/{dictionary_type}/versions` |
| Commands | `/api/v4/dictionaries/{dictionary_type}/versions/{dictionary_version}/cmds` |
| EVRs | `/api/v4/dictionaries/{dictionary_type}/versions/{dictionary_version}/evrs` |
| Telemetry channels | `/api/v4/dictionaries/{dictionary_type}/versions/{dictionary_version}/channels` |
| MIL-1553 variables | `/api/v4/dictionaries/{dictionary_type}/versions/{dictionary_version}/mil1553` |
| V&V items | `/api/v4/vnv/vis` |
| Custom scripts | `/api/v4/custom_scripts` |
| Built-in step palette | `/api/v4/step_palette/built_in` |
| Custom step palette | `/api/v4/step_palette/custom` |

The full set of routes, request/response schemas, and status codes is available in the [interactive Swagger UI](#documentation) and `openapi.yaml` — this table is intentionally a summary, not the full reference.

### Example: create and list a dictionary version

```bash
# Create a dictionary version
curl -X POST http://localhost:5000/api/v4/dictionaries/flight/versions \
  -H "Authorization: Bearer <your_jwt_token>" \
  -H "Content-Type: application/json" \
  -d '{"dictionary_version": "1.0.0", "state": "ACTIVE"}'

# List dictionary versions (paginated, sorted)
curl -H "Authorization: Bearer <your_jwt_token>" \
  "http://localhost:5000/api/v4/dictionaries/flight/versions?limit=10&offset=0&sort=ASC"
```

List responses include an `x-total-count` header with the total number of matching records (independent of `limit`/`offset`).

### List-endpoint conventions

- **Pagination**: `limit` and `offset` query parameters.
- **Sorting**: `sort=ASC` / `sort=DESC` (field varies by resource, e.g. `sort_by` on some endpoints).
- **Filtering**: field-specific query parameters on each list endpoint (see the schema/Swagger UI for the exact fields per resource).
- **Wildcard search**: `wild=true` enables case-insensitive partial matching on supported filters.
- **Bulk query**: `POST .../bulk_query` (or `.../bulk` for V&V) accepts an array of IDs and returns the matching documents.

## Configuration

All configuration is via environment variables, loaded with `dotenv` in `src/config/env.js`.

| Variable | Description | Default |
|---|---|---|
| `APP_PORT` | Port the Fastify server listens on | `5000` |
| `APP_HOST` | Host/interface the server binds to | `0.0.0.0` |
| `NODE_ENV` | Runtime environment (`development`, `production`, `test`) — selects the logger transport and controls whether the global error handler exposes raw `500` messages (route-level database errors are always generic) | `production` |
| `LOG_LEVEL` | Log verbosity read at startup | `info` |
| `ARANGO_URL` | ArangoDB connection URL | `http://localhost:8529` |
| `ARANGO_DB_NAME` | ArangoDB database name (created automatically on startup if missing) | `project_config` |
| `ARANGO_USERNAME` | ArangoDB username | `""` |
| `ARANGO_PASSWORD` | ArangoDB password | `""` |
| `PUBLIC_PEM` | PEM-encoded public key used to verify JWT bearer tokens (required — the server throws on startup if unset) | none |

## Project Structure

```text
.
├── src/
│   ├── app.js               # Process entry point (starts the Fastify server)
│   ├── server.js            # Fastify instance, plugin registration, error handler
│   ├── config/               # Environment config and step-palette seed data
│   ├── plugins/              # ArangoDB and JWT auth Fastify plugins (authenticate, requireScope)
│   ├── routes/                # Route handlers, one file per resource
│   ├── schemas/               # JSON Schema definitions for validation & Swagger
│   └── utils/                 # errorReply.js: generic error replies, real error logged
├── tests/unit/                 # Jest unit tests (routes, plugins, utils, config, security)
├── openapi.yaml                # Generated OpenAPI specification
├── Dockerfile
└── .github/workflows/ci.yml    # GitHub Actions workflow
```

## Development

```bash
npm install            # install dependencies (including devDependencies)
npm run dev             # run with nodemon (auto-reload) on src/app.js
npm start                # run once, no auto-reload

npm test                  # run the Jest unit test suite
npm run test:watch         # watch mode
npm run test:coverage       # run with a coverage report
```

There is currently no lint/format/type-check script configured in `package.json`.

## Testing & CI

The suite uses **Jest** (run via `node --experimental-vm-modules`, since the project is ESM). External dependencies — ArangoDB and JWT verification — are mocked in `tests/unit/mocks/`, so the tests perform no real I/O and require no running database.

Coverage thresholds are enforced in `jest.config.cjs`:

| Metric | Threshold |
|---|---|
| Branches | 90% |
| Functions | 98% |
| Statements | 99% |
| Lines | 99% |

**GitHub Actions** (`.github/workflows/ci.yml`) runs on every push/PR targeting `devel` or `main`:

1. **Test** — installs dependencies with `npm ci` on the Node version pinned in `.nvmrc`, then runs `npm run test:coverage`.
2. **Docker Build** — builds the production image (`docker build`) after the test job succeeds.

## Documentation

- **Swagger UI** (interactive, generated from the live schemas): `http://localhost:5000/api-docs` when the server is running.
- **OpenAPI specification**: [`openapi.yaml`](./openapi.yaml).
- **[DeepWiki](./docs/README.md)**: architecture, data flow, configuration reference, testing/CI internals, security posture, and extension guides.

The Swagger UI and `openapi.yaml` are the authoritative references for request/response payloads, query parameters, and error formats for every endpoint. The DeepWiki is the authoritative reference for *how the service is implemented*.

## Docker

```bash
docker build -t dict_service:latest .

docker run -p 5000:5000 \
  -e ARANGO_URL=http://arangodb:8529 \
  -e ARANGO_DB_NAME=project_config \
  -e ARANGO_USERNAME=root \
  -e ARANGO_PASSWORD=password \
  -e PUBLIC_PEM="your_pem_key" \
  dict_service:latest
```

The image is built `FROM` a Node 24.22.1 Alpine base (see `Dockerfile`). Only production dependencies are installed in the image, and it listens on port `5000` by default.

## Contributing

There is no `CONTRIBUTING.md` in this repository yet. In the meantime:

1. Clone the repository and create a branch off `devel`.
2. Make your changes and add/update tests under `tests/unit/`.
3. Run `npm test` (and `npm run test:coverage` to check thresholds) before opening a PR.
4. Open a pull request against `devel`; GitHub Actions CI must pass.

## License

This project is licensed under the **Apache License 2.0**.
