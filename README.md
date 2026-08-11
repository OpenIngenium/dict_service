# Project Config Service (Dictionary Service)

A Fastify-based REST API service for managing Ingenium project configurations, including dictionaries, custom scripts, and verification & validation data.

## Prerequisites
* Node.js 24+ (LTS)
* npm
* ArangoDB (local or remote)

## Local Setup

1. **Clone the repository:**
   ```bash
   git clone git@github.jpl.nasa.gov:Ingenium/dict_service.git
   cd dict_service
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Configure environment variables:**
   
   Create a `.env` file in the root directory with the following variables:
   ```env
   # Server Configuration
   APP_PORT=5000
   APP_HOST=0.0.0.0
   NODE_ENV=development
   LOG_LEVEL=info

   # ArangoDB Configuration
   ARANGO_URL=http://localhost:8529
   ARANGO_DB_NAME=project_config
   ARANGO_USERNAME=root
   ARANGO_PASSWORD=your_password

   # JWT Authentication
   PUBLIC_PEM=your_public_pem_key
   ```

4. **Start ArangoDB:**
   
   If using Docker:
   ```bash
   docker run -p 8529:8529 -e ARANGO_ROOT_PASSWORD=your_password arangodb/arangodb:latest
   ```

5. **Run the service:**
   
   Development mode (with auto-reload):
   ```bash
   npm run dev
   ```
   
   Production mode:
   ```bash
   npm start
   ```

6. **Access the API:**
   - API base URL: `http://localhost:5000/api/v4`
   - Swagger documentation: `http://localhost:5000/api-docs`

## Overview

The Project Config Service manages spacecraft project configurations stored in ArangoDB. It provides REST APIs for:

- **Dictionaries**: Flight and SSE dictionary version management
- **Dictionary Content**: Commands, EVRs, Telemetry Channels, MIL-1553 variables
- **Verification & Validation**: Verification items (VIs) with associated activities
- **Custom Scripts**: Script definitions with input/output schemas and UI layouts
- **Step Palette**: Built-in and custom step definitions for workflow automation

### Database Architecture

The service uses ArangoDB with the following collections:

| Collection | Description | Auto-Seeded |
|------------|-------------|-------------|
| `dictionary` | Dictionary metadata (type, version, state) | No |
| `command` | Flight/SSE commands with arguments | No |
| `evr` | Event records | No |
| `channel` | Telemetry channels | No |
| `mil1553` | MIL-1553 bus variables | No |
| `vnv` | Verification & validation items | No |
| `custom_script` | Custom script definitions | No |
| `step_palette` | Built-in and custom step definitions | Yes (20 built-in steps) |

**Unique Indexes** are automatically created on key fields to ensure data integrity and optimize queries.

#### Auto-Seeding

The service automatically seeds **20 built-in steps** into the `step_palette` collection on startup if they don't already exist. This includes steps for:
- Manual operations (Manual Input, Manual EIP, Manual Verification)
- Commands (CMD, CMD_FILE, CMD_SCMF, CMD_SSE)
- Telemetry (VERIFY_EHA, WAIT_EHA, QUERY_EVR, WAIT_EVR)
- Data Products (LIST_DATA_PRODUCTS, WAIT_DATA_PRODUCTS)
- Configuration (VENUE_CONFIG_MANUAL, ENVIRONMENT_MANUAL)
- Hardware (BUS_1553)
- Scripting (CUSTOM_SCRIPT)
- Timing (WAIT, TIME_REFERENCE)

Built-in steps are defined in `src/config/seed_builtin_steps.js`.

### Authentication

All endpoints (except `/health`) require JWT bearer token authentication. Include the token in the `Authorization` header:

```
Authorization: Bearer <your_jwt_token>
```

### API Features

- **Pagination**: Use `limit` and `offset` query parameters
- **Sorting**: Use `sort=ASC` or `sort=DESC`
- **Filtering**: Field-specific filters available on list endpoints
- **Wildcard Search**: Set `wild=true` for partial/fuzzy matching
- **Bulk Queries**: POST endpoints for querying multiple items by ID
- **Total Count**: Check the `x-total-count` response header for pagination

## Docker Deployment

Build the Docker image:
```bash
docker build -t dict_service:latest .
```

Run the container:
```bash
docker run -p 5000:5000 \
  -e ARANGO_URL=http://arangodb:8529 \
  -e ARANGO_DB_NAME=project_config \
  -e ARANGO_USERNAME=root \
  -e ARANGO_PASSWORD=password \
  -e PUBLIC_PEM="your_pem_key" \
  dict_service:latest
```

## API Endpoints

### Health Check
- `GET /api/v4/health` - Service health status (no auth required)

### Dictionary Management
- `GET /api/v4/dictionaries/{dictionary_type}/versions` - List dictionary versions
- `POST /api/v4/dictionaries/{dictionary_type}/versions` - Create dictionary version
- `GET /api/v4/dictionaries/{dictionary_type}/versions/{version}` - Get version details
- `PATCH /api/v4/dictionaries/{dictionary_type}/versions/{version}` - Update version
- `DELETE /api/v4/dictionaries/{dictionary_type}/versions/{version}` - Delete version

### Dictionary Content (Commands, EVRs, Channels, MIL-1553)
Each content type follows similar patterns:
- `GET /api/v4/dictionaries/{type}/versions/{version}/{content_type}` - List items
- `POST /api/v4/dictionaries/{type}/versions/{version}/{content_type}` - Create items (bulk)
- `GET /api/v4/dictionaries/{type}/versions/{version}/{content_type}/{id}` - Get item
- `PATCH /api/v4/dictionaries/{type}/versions/{version}/{content_type}/{id}` - Update item
- `DELETE /api/v4/dictionaries/{type}/versions/{version}/{content_type}/{id}` - Delete item
- `POST /api/v4/dictionaries/{type}/versions/{version}/{content_type}/bulk_query` - Bulk query

Where `{content_type}` is one of: `cmds`, `evrs`, `channels`, `mil1553`

### V&V
- `GET /api/v4/vnv/vis` - List verification items
- `POST /api/v4/vnv/vis` - Create verification items (bulk)
- `GET /api/v4/vnv/vis/{vi_id}` - Get verification item
- `PATCH /api/v4/vnv/vis/{vi_id}` - Update verification item
- `DELETE /api/v4/vnv/vis/{vi_id}` - Delete verification item
- `POST /api/v4/vnv/vis/bulk` - Bulk query verification items

### Custom Scripts
- `GET /api/v4/custom_scripts` - List scripts
- `POST /api/v4/custom_scripts` - Create scripts (bulk)
- `GET /api/v4/custom_scripts/{script_id}` - Get script
- `PATCH /api/v4/custom_scripts/{script_id}` - Update script
- `DELETE /api/v4/custom_scripts/{script_id}` - Delete script
- `POST /api/v4/custom_scripts/bulk_query` - Bulk query scripts

### Step Palette
**Built-in Steps:**
- `GET /api/v4/step_palette/built_in` - List all built-in steps (20 auto-seeded)
- `PATCH /api/v4/step_palette/built_in/{step_type}` - Update built-in step (enable/disable, display name)

**Custom Steps:**
- `GET /api/v4/step_palette/custom` - List all custom steps
- `POST /api/v4/step_palette/custom` - Create custom steps (bulk)
- `GET /api/v4/step_palette/custom/{step_id}` - Get custom step details
- `PATCH /api/v4/step_palette/custom/{step_id}` - Update custom step
- `DELETE /api/v4/step_palette/custom/{step_id}` - Delete custom step

## Development

### Project Structure
```
dict_service/
├── src/
│   ├── app.js                      # Application entry point
│   ├── server.js                   # Fastify server configuration
│   ├── config/
│   │   ├── env.js                  # Environment variables
│   │   └── seed_builtin_steps.js  # Built-in steps seed data
│   ├── plugins/
│   │   ├── arangodb.js             # ArangoDB plugin (auto-seeds built-in steps)
│   │   └── auth.js                 # JWT authentication plugin
│   ├── routes/
│   │   ├── dictionary.js           # Dictionary routes
│   │   ├── dictionaryContent.js    # Content routes (cmds, evrs, etc.)
│   │   ├── vnv.js                  # V&V routes
│   │   ├── customScript.js         # Custom script routes
│   │   ├── stepPalette.js          # Step palette routes
│   │   └── health.js               # Health check
│   └── schemas/
│       ├── dictionarySchema.js
│       ├── dictionaryContentSchema.js
│       ├── vnvSchema.js
│       ├── customScriptSchema.js
│       ├── stepPaletteSchema.js
│       └── shared_schemas/
│           └── sharedSchemas.js
├── tests/
│   └── unit/                        # Jest unit tests (fast, fully mocked)
│       ├── mocks/                   # Reusable DB/cursor/app test helpers
│       ├── routes/                  # Route handler tests
│       ├── plugins/                 # auth & arangodb plugin tests
│       ├── config.test.js           # env/seed/schema tests
│       ├── app.test.js              # entrypoint tests
│       └── server.test.js           # server wiring & error handler tests
├── jest.config.cjs
├── .nvmrc                           # Pins Node runtime to match the Dockerfile
├── package.json
├── Dockerfile
├── Jenkinsfile
└── README.md
```

### Running Tests

The service uses **Jest** for fast, isolated unit tests. All external
dependencies (ArangoDB, JWT verification collaborators, timers) are mocked, so
the suite performs **no real I/O** and is fully deterministic.

**Prerequisites:**
- Node.js 24 (matches the Dockerfile; run `nvm use` to select the pinned version)

**Run the tests:**
```bash
nvm use            # selects Node 24 from .nvmrc
npm install

npm test           # run all unit tests
npm run test:watch # watch mode
npm run test:coverage  # run with a coverage report
```

Coverage thresholds are enforced in `jest.config.cjs`. First-party business
logic (routes, plugins, config, schemas) is covered at ~100%; the only
uncovered branches are unreachable by design (JSON-schema-supplied query
defaults, truthiness checks on required route params, and Swagger's disabled
`transformStaticCSP`).

Legacy Python integration tests have been retired in favor of these unit tests,
per the Ingenium testing strategy shift toward fast in-service unit testing.

