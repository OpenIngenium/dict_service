# Configuration

[← Back to DeepWiki Home](./README.md)

All configuration is environment-variable based, centralized in `src/config/env.js`. There are no other configuration files (no `config.json`, no `.yaml` config, no multi-environment config directories) — this is an **observed fact** about the repository, not an assumption.

## Loading mechanism & precedence

```js
import dotenv from 'dotenv';
dotenv.config({ quiet: true });          // 1. loads .env from the process CWD, if present
export const APP_PORT = process.env.APP_PORT || 5000;   // 2. process.env wins if set, else this default
```

Precedence, highest to lowest:

1. **Actual process environment variables** at runtime (e.g. set by Docker `-e`, Kubernetes, or the shell) — these are already present in `process.env` before `dotenv.config()` runs, and `dotenv` by default does **not** override existing `process.env` values.
2. **Values loaded from a `.env` file** in the working directory, if one exists and the variable wasn't already set.
3. **Hard-coded defaults** in `env.js` (the `|| <default>` fallback), used only when a variable is neither set in the environment nor in `.env`.

`dotenv.config({ quiet: true })` is used specifically to suppress dotenv's own promotional/startup console output (per the inline comment in `env.js`), not to change loading behavior.

## Variable reference

| Variable | Required? | Default (`env.js`) | Used by | Notes |
|---|---|---|---|---|
| `APP_PORT` | No | `5000` | `src/app.js` (`fastify.listen`), Swagger `servers[0].url` | |
| `APP_HOST` | No | `'0.0.0.0'` | same as above | |
| `NODE_ENV` | No | `'production'` | `src/server.js` (logger transport selection), `src/server.js` error handler (whether to expose raw 500 messages) | Recognized values: `development`, `production`, `test`; anything else falls back to the `production`-equivalent logger (`true`) per the `?? true` fallback. |
| `LOG_LEVEL` | No | `'info'` | Exported by `env.js` | **Not currently wired into the Pino logger options in `server.js`** — see [Architecture § Logging](./architecture.md#logging). Its effect on actual log verbosity is not established by the code. |
| `ARANGO_URL` | No | `'http://localhost:8529'` | `src/plugins/arangodb.js` (`Database({ url })`) | |
| `ARANGO_DB_NAME` | No | `'project_config'` | `src/plugins/arangodb.js` | Created automatically at startup if it doesn't exist. |
| `ARANGO_USERNAME` | No | `''` | `src/plugins/arangodb.js` (`auth.username`) | |
| `ARANGO_PASSWORD` | No | `''` | `src/plugins/arangodb.js` (`auth.password`) | |
| `PUBLIC_PEM` | **Yes** | *(none — `undefined` if unset)* | `src/plugins/auth.js` (`jwt.verify(token, secret)`) | PEM-encoded public key used to **verify** (not issue) incoming JWTs. If unset, `authPlugin` throws synchronously during plugin registration, which aborts server startup (see [Troubleshooting](./troubleshooting.md)). |

`COLLECTION_NAMES` (also exported from `env.js`) is not an environment variable — it's a hard-coded array (`['dictionary', 'command', 'channel', 'evr', 'mil1553', 'vnv', 'custom_script', 'step_palette']`) consumed by `arangodb.js` to know which collections to bootstrap.

## `.env` file

A `.env` file at the repository root is the conventional way to supply these variables in local development (see [Development](./development.md)). It is `.gitignore`d (`.env` appears in `.gitignore`) and excluded from the Docker build context (`.dockerignore` lists `.env` and `.env.*`), so it is never committed or baked into the container image — configuration for Docker/production must be supplied via real environment variables (`docker run -e VAR=value ...`).

## Configuration in tests

`tests/unit/config.test.js` directly exercises both branches of every default in `env.js` (unset → default; set → override), using `jest.resetModules()` + `jest.unstable_mockModule('dotenv', ...)` to prevent a local `.env` file from masking the "unset" test cases. Individual route/plugin tests set `process.env.PUBLIC_PEM` and `process.env.NODE_ENV` directly (see `tests/unit/server.test.js`) rather than relying on a `.env` file, so the test suite has no dependency on any actual `.env` contents.

## Related pages

- [Development](./development.md) — how to populate `.env` for local runs.
- [Security](./security.md) — the security implications of `PUBLIC_PEM` verification-only auth.
- [Troubleshooting](./troubleshooting.md) — startup failures tied to missing configuration.
