# Development

[← Back to DeepWiki Home](./README.md)

## Prerequisites

- **Node.js 24+** — pinned to `24.22.1` in `.nvmrc`; `package.json#engines.node` requires `>=24`. `npm run dev`/`npm start`/`npm test` rely on ESM-only syntax (`"type": "module"` in `package.json`), and the test scripts explicitly invoke Node with `--experimental-vm-modules` (see [Testing](./testing.md)).
- **npm** (lockfile is `package-lock.json`; use `npm ci` in CI/reproducible contexts, `npm install` locally).
- **An ArangoDB instance** reachable at `ARANGO_URL` — required at startup, not optional (see [Architecture](./architecture.md#startup-sequence)).

## Setup

```bash
git clone https://github.com/OpenIngenium/dict_service.git
nvm use            # selects Node 24.22.1 per .nvmrc, if using nvm
npm install         # installs dependencies + devDependencies
```

Create a `.env` file at the repository root (see [Configuration](./configuration.md) for the full variable reference):

```env
APP_PORT=5000
APP_HOST=0.0.0.0
NODE_ENV=development
LOG_LEVEL=info

ARANGO_URL=http://localhost:8529
ARANGO_DB_NAME=project_config
ARANGO_USERNAME=root
ARANGO_PASSWORD=your_password

PUBLIC_PEM=your_public_pem_key
```

`PUBLIC_PEM` is mandatory — omitting it causes the server to throw during startup (`src/plugins/auth.js`). For local development, this must be a PEM-encoded public key matching whatever private key you use to sign test JWTs; this repository contains no token-issuing code, so generating test tokens is left to the developer (e.g. via the `jsonwebtoken` CLI/API directly, or any JWT tool, matching the algorithm/keypair you supply).

If you don't already have ArangoDB running:

```bash
docker run -p 8529:8529 -e ARANGO_ROOT_PASSWORD=your_password arangodb/arangodb:latest
```

## Running the service

```bash
npm run dev     # nodemon ./src/app.js — auto-restarts on file changes
npm start        # node ./src/app.js — single run, no auto-reload
```

Verify it started:

```bash
curl http://localhost:5000/api/v4/health
# { "status": "OK" }
```

Interactive API docs: `http://localhost:5000/api-docs`.

## Linting, formatting, type checking

**None are configured.** `package.json#scripts` defines only `start`, `dev`, `test`, `test:watch`, `test:coverage` — there is no `lint`, `format`, or `typecheck` script, and no `.eslintrc*`/`.prettierrc*`/`tsconfig.json` file exists in the repository. Code style consistency is presently enforced only through code review, not tooling. If you introduce linting/formatting, update this page and [CI/CD](./ci-cd.md) accordingly.

## Debugging

- In `development` mode, logs are pretty-printed and colorized via `pino-pretty` (single-line, with timestamps, `pid`/`hostname` stripped) — see `src/server.js`'s `envToLogger` map.
- In `test` mode, logging is disabled entirely (`logger: false`), so `console`/debugger statements are your primary tool when iterating on a failing test.
- Because ArangoDB access and JWT verification are both injected as decorators (`fastify.db`, `fastify.authenticate`, `fastify.requireScope`), you can exercise route handlers in isolation using `tests/unit/mocks/testHelpers.js#buildTestApp` without any real database or valid token — see [Testing](./testing.md) for the pattern, which is also useful for interactive debugging via a scratch test file.
- Startup failures are logged via `fastify.log.error` (or `console`/process-level, before the logger exists) and result in `process.exit(1)` — check the log line rather than assuming a silent hang; see [Troubleshooting](./troubleshooting.md).

## Related pages

- [Configuration](./configuration.md) — full environment variable reference.
- [Testing](./testing.md) — running and writing tests.
- [Extending the Service](./extending.md) — adding new resources/routes/steps.
