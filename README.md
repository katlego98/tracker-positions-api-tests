# Tracker Positions API – Automated API Tests

Automated API test suite for the Tracker telematics **Positions API**, built with
**Postman + Newman**, **Microsoft SQL Server** for test data management, and an
**Azure DevOps YAML** pipeline.

The repository also contains a small **.NET 8 minimal API** (`api/`) that implements the
contract (including OData `$filter`, `$orderby`, `$top`, `$count`) on top of SQL Server,
so the suite runs locally without depending on an external service. Design decisions
and trade-offs are in [SOLUTION.md](SOLUTION.md).

## Repository layout

| Path | Purpose |
|---|---|
| `postman/TrackerPositions.postman_collection.json` | The test suite: 74 requests in 13 folders, including a data-driven folder |
| `postman/data/position-boundaries.json` | Boundary cases for `POST /positions` (one object per case, run with Newman `-d`) |
| `postman/local.postman_environment.json` | Environment template (`baseUrl`, `apiKey`, `runId`) with no secrets |
| `db/schema.sql` | Idempotent schema (`Devices`, `Positions`) |
| `db/seed.sql` | Deterministic seed data used by the OData assertions |
| `db/cleanup.sql` | Removes seed rows and every row created by the tests |
| `scripts/run-tests.js` | Runner: cleanup → seed → Newman (main suite, then boundary cases) → cleanup (always), returns a non-zero exit code on failure |
| `scripts/junit-iterations.js` | JUnit writer for the boundary pass (Newman's built-in reporter keeps only the last iteration) |
| `scripts/db.js` | Runs the SQL scripts (`npm run db:schema / db:seed / db:cleanup`) |
| `api/Tracker.Positions.Api` | The API under test (.NET 8, EF Core, ASP.NET Core OData) |
| `azure-pipelines.yml` | Azure DevOps pipeline (Microsoft-hosted `ubuntu-latest`) |
| `docker-compose.yml` | Local SQL Server 2022 |

## Prerequisites

- Docker (for SQL Server), or an existing SQL Server / LocalDB instance
- Node.js 18+ (20 recommended)
- .NET 8 SDK (only needed to run the bundled API)

## Run locally

```bash
cp .env.example .env              # adjust values if needed; .env is git-ignored
npm ci
docker compose up -d --wait       # SQL Server 2022 on localhost:1433
npm run db:schema                 # create database + tables (idempotent)

npm run api:start                 # terminal 1: API on http://localhost:5080
npm test                          # terminal 2: seed → Newman (2 passes) → cleanup
```

`npm test` exits with code `0` only if every assertion passes. Reports are written to `reports/`:

- `reports/junit.xml` and `reports/junit-boundaries.xml`: JUnit XML (machine-readable); the second has one test suite per request per case
- `reports/report.html` and `reports/report-boundaries.html`: HTML reports from htmlextra (human-readable; the API key is excluded)
- The console shows the Newman CLI output.

You can re-run `npm test` as often as you like. Each run removes leftover test data first
and cleans up afterwards, even when tests fail.

### Configuration

All configuration comes from environment variables. A `.env` file is just a local convenience.

| Variable | Used by | Example |
|---|---|---|
| `BASE_URL` | tests | `http://localhost:5080` |
| `API_KEY` | tests + API | `local-dev-key` |
| `DB_CONNECTION` | tests + API | `Server=localhost,1433;Database=TrackerPositions;User Id=sa;Password=...;TrustServerCertificate=True` |
| `MSSQL_SA_PASSWORD` | docker compose | `Your_strong_Passw0rd!` |
| `REPORTS_DIR` | runner (optional) | `reports` |
| `TEST_RUN_ID` | runner (optional) | defaults to a timestamp-based id |

To test another deployment that follows the contract, point `BASE_URL`, `API_KEY` and
`DB_CONNECTION` at it and run `npm test`.

### Database helpers

```bash
npm run db:schema    # create/upgrade schema
npm run db:seed      # insert seed data (tagged with a TestRunId)
npm run db:cleanup   # delete all seed/test data and print what remains (should be 0)
```

The scripts use sqlcmd-compatible syntax (`GO`, `$(TestRunId)`), so they also work directly:
`sqlcmd -S localhost -U sa -P "$MSSQL_SA_PASSWORD" -C -d TrackerPositions -i db/seed.sql -v TestRunId=manual`.

### Running in the Postman app

1. Import the collection and `postman/local.postman_environment.json`.
2. Set `apiKey` in the environment.
3. Run `npm run db:seed` so the seed data the OData tests expect exists.
4. Run the collection with the Collection Runner. If `runId` is empty, a collection pre-request script generates one.
   Folder `03b` is skipped without a data file; run that folder on its own and select `postman/data/position-boundaries.json` as the data file.
5. Run `npm run db:cleanup` when you are done.

## Adding or changing tests

The Postman collection JSON is the source of truth. Edit it in the Postman app (then export it over
`postman/TrackerPositions.postman_collection.json`) or by hand.

**Shared helpers.** The collection-level *Tests* script defines `helpers(pm)`. Each request's test script
starts with one line and then calls the helpers:

```js
const { check, seed, store, testIds } = helpers(pm);
check.collection();                               // 200 + OData collection schema
const alpha = seed.device('D-SEED-ALPHA');
check.idsInOrder(seed.ids(alpha, 'desc'));        // expected ids come from the seed data
check.count(seed.ids(alpha).length);
```

| Helper | Purpose |
|---|---|
| `check.status(code)`, `check.schema('position' \| 'collection' \| 'problem')` | Basic response checks |
| `check.problem(code)`, `check.validation(...fields)`, `check.odataError(/regex/)` | Error responses (RFC 7807) |
| `check.collection()`, `check.ids()`, `check.idsInOrder()`, `check.count()`, `check.length()`, `check.every()`, `check.sorted()` | OData query responses |
| `check.echoesRequest()`, `check.location()`, `check.equals()`, `check.matchesSeed(id)` | Single positions |
| `seed.ids(predicate, 'asc' \| 'desc')`, `seed.device()`, `seed.between()`, `seed.and()`, `seed.row(id)` | Expected results from the seed data |
| `store.set/get/push(key, value)` | Pass JSON values between requests |
| `testIds('int-1', ...)` | Resolve ids created by this run (`T-{runId}-...`) |

Response time and JSON content type are checked for every request automatically.

**Changing seed data.** `db/seed.sql` inserts the rows, and the `seedPositions` collection variable holds the
same rows for assertions. Update both together. Tests derive expected ids, order and counts from
`seedPositions`, so no individual request needs editing.

**Adding a boundary case for POST /positions.** Add an object to `postman/data/position-boundaries.json`
(one case per line); no request changes are needed.

```json
{ "case": "latitude null", "set": { "latitude": null }, "expectedStatus": 400, "errorFields": ["latitude"] }
```

| Key | Meaning |
|---|---|
| `case` | Name shown in front of every assertion, e.g. `[latitude above 90] Status code is 400` |
| `set` | Fields to override on a valid default body. Values keep their JSON type, so `"-33.9"` is sent as a string and `null` as null. `{{runId}}` is resolved in strings. |
| `omit` | Fields to leave out of the body |
| `expectedStatus` | `201`: the response echoes the input and the GET that follows returns the same position. `400`: validation problem, and the GET returns 404. |
| `errorFields` | Fields that must appear in `errors` (for `400`) |

**Adding a request.** Put it in the matching folder and keep the ordering rules:

- Requests that create data use ids prefixed `T-{{runId}}-` and device ids prefixed `D-T-{{runId}}-`, so cleanup removes them.
- Queries that should only see seed data are scoped with `startswith(deviceId,'D-SEED-')` or a seed device id.
- Folders run top to bottom, so a request that reads saved values must come after the one that stores them.

## Azure DevOps pipeline

`azure-pipelines.yml` runs on a Microsoft-hosted `ubuntu-latest` agent:

1. Installs Node 20 and the .NET 8 SDK, then runs `npm ci` (Newman and its reporters).
2. Checks that the required secrets are set.
3. Starts SQL Server in a container (`docker compose up --wait`) and applies the schema.
4. Builds and starts the API, then waits for `/health`.
5. Runs `npm test`: seed → Newman (main suite, then the boundary pass) with `cli`, JUnit and `htmlextra` reporters → cleanup.
6. Publishes `junit*.xml` with `PublishTestResults@2`, and the HTML report and API log as a pipeline artifact.

Steps 5 and 6 fail the pipeline when any test fails.

**Setup:** create a pipeline from this repo, then add these secret variables:
`API_KEY` and `MSSQL_SA_PASSWORD`. To test an already deployed environment, also set `BASE_URL` and `DB_CONNECTION`,
then queue the pipeline with **startLocalEnvironment** unchecked.

> New Azure DevOps organisations must request the free Microsoft-hosted parallel job grant
> (https://aka.ms/azpipelines-parallelism-request) before pipelines can run.
