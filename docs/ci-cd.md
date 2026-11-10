# CI/CD

[← Back to DeepWiki Home](./README.md)

This repository's CI is defined by **GitHub Actions** (`.github/workflows/ci.yml`). Any additional internal build/deployment pipeline is maintained outside this repository and is not documented here.

## GitHub Actions — `.github/workflows/ci.yml`

```mermaid
flowchart TD
    Trigger["push or pull_request\ntargeting devel or main"] --> Test
    subgraph Test[Job: test]
        T1[actions/checkout@v5] --> T2["actions/setup-node@v5\nnode-version-file: .nvmrc, cache: npm"]
        T2 --> T3[npm ci] --> T4[npm run test:coverage]
    end
    Test -->|needs: test| Docker
    subgraph Docker[Job: docker]
        D1[actions/checkout@v5] --> D2["docker build -t dict_service:${{ github.sha }} ."]
    end
```

- **Triggers:** `push` and `pull_request` events targeting the `devel` or `main` branches.
- **Concurrency:** grouped by `${{ github.workflow }}-${{ github.ref }}` with `cancel-in-progress: true` — a new push to the same branch/PR cancels an in-flight run for that ref.
- **Permissions:** `contents: read` only (no write permissions requested).
- **Job `test`:** checks out the repo, sets up Node using the version pinned in `.nvmrc` (`24.22.1`) with npm caching enabled, installs with `npm ci` (uses `package-lock.json` exactly, no lockfile drift), then runs `npm run test:coverage` — which fails the job if Jest's coverage thresholds (`jest.config.cjs`) are not met (see [Testing](./testing.md)).
- **Job `docker`:** depends on (`needs: test`) the test job passing; checks out the repo again and runs `docker build -t dict_service:${{ github.sha }} .` using the repository's `Dockerfile`.

**What this workflow does *not* do**, based strictly on its content: it does not push the built image to any registry, does not run linting (none is configured — see [Development](./development.md)), and does not deploy anywhere. Whether/how images are published or deployed beyond this build step is **not documented in this repository**.

## Release process

The repository does not contain a documented release/versioning process (no `CHANGELOG.md`, no GitHub release workflow, no semantic-release-style tooling). `package.json#version` is `1.0.0` and there is no evidence in `.github/workflows/` of it being bumped automatically. **Unknown / not documented.**

## Related pages

- [Testing](./testing.md) — what `npm run test:coverage` actually runs.
- [Development](./development.md) — the same Docker build step, run locally.
