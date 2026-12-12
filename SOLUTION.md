# SOLUTION

## Overview

```mermaid
flowchart LR
    subgraph Runner["npm test (scripts/run-tests.js)"]
        A[cleanup.sql] --> B[seed.sql] --> C[Newman: Postman collection] --> D[cleanup.sql]
    end
    C -- "HTTP + X-Api-Key" --> API[".NET 8 Positions API<br/>EF Core + ASP.NET Core OData"]
    A & B & D -- "mssql (Node)" --> SQL[(SQL Server<br/>TrackerPositions)]
    API --> SQL
    C --> R["reports/junit*.xml<br/>reports/report*.html"]
```

- **Test framework:** Postman collection run headlessly with Newman. Newman runs through its Node API from a small runner script, not the CLI.
- **System under test:** a .NET 8 minimal API that I wrote to implement the contract. It reads from and writes to the same SQL Server that the tests seed.
- **Test data:** SQL scripts for schema, seed and cleanup. The runner executes them automatically before and after every Newman run.
- **CI:** Azure DevOps YAML on a Microsoft-hosted Ubuntu agent. SQL Server runs in Docker, results are published as JUnit, and reports are saved as artifacts.

## Key decisions and trade-offs

### 1. My own .NET API as the target instead of a mock
- **Why:** a Postman mock server, json-server or Prism cannot evaluate OData expressions, so `$filter`, `$orderby`, `$top` and `$count` assertions would only check canned responses. Tracker's services are C#/.NET, so a .NET API with `Microsoft.AspNetCore.OData` is close to what the tests would target in production. Because the API reads from SQL Server, the seed data actually drives the query results, and the data-management task has real effect.
- **Trade-off:** more code to own (about 480 lines of C#). To keep it small it uses minimal APIs for POST/GET-by-id, one OData controller for the query endpoint, and no EF migrations (`db/schema.sql` is the single source of truth).

### 2. OData via ASP.NET Core OData, restricted with an allow-list
`[EnableQuery]` is configured to allow only the options the contract asks for. Everything else returns `400`:

- query options: `$filter`, `$orderby`, `$top`, `$count`
- functions: `startswith`, `contains`
- comparison and logical operators: `eq ne gt ge lt le and or`; no arithmetic operators
- `$orderby` only on `occurredAt`
- `MaxTop = 1000`

The `IQueryable` is composed over EF Core, so filters, sorting and paging are translated to SQL rather than evaluated in memory.

### 3. Runner script (Node) rather than sqlcmd and shell scripts
`scripts/run-tests.js` runs **cleanup → seed → Newman → cleanup**, with the final cleanup in a `finally` block. Advantages:

- The same command works on Windows, macOS, Linux and CI agents. Only Node is needed, no `sqlcmd` install.
- Teardown always runs, even when Newman crashes.
- The process exit code reflects assertion failures, so CI fails without extra parsing.

The SQL files stay sqlcmd-compatible (`GO` separators, `$(TestRunId)` variables), so a DBA can run them by hand.

### 4. Test-data isolation and re-runnability
- **Seed data:**
  - Three devices (`D-SEED-ALPHA/BRAVO/CHARLIE`) with 11 positions at known timestamps.
  - The rows cover boundary cases: `23:59:59` and `00:00:00` the next day test inclusive ranges, and one row on another day tests exclusion. This makes every OData assertion deterministic (exact IDs, order and counts).
  - Seed rows are tagged with `TestRunId`.
- **Data created by tests:**
  - Positions are created through the API with IDs prefixed `T-{runId}-` and device IDs prefixed `D-T-{runId}-`.
  - `runId` is unique per run (the Build ID in CI), so concurrent or repeated runs never collide.
- **Cleanup:**
  - `cleanup.sql` deletes by tag and prefix, children before parents.
  - It runs before and after each run, so data left by an aborted run is also removed. No manual cleanup is ever needed.
  - It returns the number of remaining test rows, which the runner logs (it should be 0).
- **Query isolation:** OData queries that could also match test-created data are scoped to seed devices, for example `startswith(deviceId,'D-SEED-')`. Assertions therefore stay exact even if the database has other data.

### 5. Suite structure
The suite has 13 folders that run in order. Folder 03b runs separately, once per case in `postman/data/position-boundaries.json`. The collection runs top to bottom, so folders that create data come before the ones that query it.

| Folder | Focus |
|---|---|
| 00 Health | Liveness |
| 01 Authentication | Missing, invalid and empty key → 401; unauthenticated writes are not persisted; header name is case-insensitive |
| 02 POST functional | Create → GET round trip, optional fields, offset normalisation, milliseconds, min/max boundaries |
| 03 POST negative | Malformed JSON, 415, 409 duplicate (with checks that nothing was persisted or overwritten) |
| 03b POST boundaries (data-driven) | 52 cases: lat/lon at, just inside and just outside the limits, wrong types, null and missing fields, ID rules, 19 timestamp formats (offsets, fractional seconds, leap days, impossible dates, missing offset), speed and heading limits. Accepted rows are read back with GET; rejected rows are checked as not stored |
| 04 GET by id | Exact seeded values, 404s |
| 05 $filter | Equality, date ranges, inclusive bounds, quoted literals, timezone offsets, the contract's example query, `or`, empty results |
| 06 String functions | `startswith`, `contains`, and combined with a date range |
| 07 $orderby | asc, desc, default direction, across devices |
| 08 $top | 0, 1, 3, more than the result set, 1000 (max), 1001, -1, `abc` |
| 09 $count | Count equals items, count is the total rather than the page size with `$top`, `false`, omitted, invalid |
| 10 Invalid OData | Unknown property, syntax error, unsupported function, operator or option, invalid date, unsortable property |
| 11 Data integrity | Create 3 positions out of order, then check that filter, count, sort, `$top`, sub-range and GET-by-id all agree, and that the seed data is unaffected |

**Maintainability:**
- Shared helpers (`check`, `seed`, `store`, `testIds`) are defined once in the collection-level test script, so a request's test script is usually 2–5 lines. They are a factory, `helpers(pm)`, because a `pm` object captured from the collection script cannot persist variable writes made from a request script.
- Expected ids, order and counts are derived from one `seedPositions` collection variable that mirrors `db/seed.sql`, rather than hard-coded in each request. A change to the seed data means updating those two places only.
- Field boundaries are data, not requests: a new case is one JSON object (`set` overrides, `omit` removals, expected status and error fields), so values keep their JSON types. The data-driven folder runs in its own Newman pass because `-d` repeats everything it runs once per row. Newman's built-in JUnit reporter keeps only the last iteration of a request, so `scripts/junit-iterations.js` writes the JUnit file for that pass.
- The JSON schemas for a position, a collection and a problem response are stored once as collection variables and validated with `pm.response.to.have.jsonSchema`.
- Response-time and content-type checks run for every request from a collection-level test script.
- Auth is defined once at collection level (`apikey` → `X-Api-Key: {{apiKey}}`) and overridden only in the auth tests.

### 6. Secrets and configuration
- `baseUrl`, `apiKey` and the DB connection are always injected from environment variables. The committed environment file has an empty `apiKey`.
- The HTML report excludes the `X-Api-Key` header and the `apiKey` variable.
- I did not add Newman's JSON reporter, because its export includes environment values.
- In Azure DevOps the values are secret pipeline variables. They are mapped into each step through `env:`, which secrets require.

### 7. Pipeline
- One job on `ubuntu-latest`. A `startLocalEnvironment` parameter chooses between:
  - starting SQL Server and the API on the agent (the default), or
  - testing an existing deployment using the `BASE_URL` and `DB_CONNECTION` secrets.
- A validation step fails fast with a clear message when a secret is missing.
- `PublishTestResults@2` (JUnit) and `PublishPipelineArtifact` run with `succeededOrFailed()` / `always()`, so results are available for failed builds too.
- The pipeline fails through `npm test`'s exit code, and also through `failTaskOnFailedTests` as a second safeguard.

## Intentional deviations from or interpretations of the contract

| Area | Behaviour | Reason |
|---|---|---|
| POST success | `201 Created` + `Location: /positions/{id}`, body echoes the stored resource | Standard REST semantics; lets tests follow the link |
| Duplicate id | `409 Conflict`; the original is not modified | Ingestion should be idempotent-safe; an upsert would hide device bugs |
| Errors | RFC 7807 problem details (`400` has a per-field `errors` map) for validation, auth, 404, 409 and 415 | Consistent, machine-checkable error contract |
| `occurredAt` | Must be ISO 8601 **with an offset** (`Z` or `±hh:mm`); stored and returned in UTC (`...Z`), millisecond precision | Timestamps without an offset are ambiguous for a multi-region fleet |
| `speedKph`, `headingDeg` | Optional; when present, `speedKph >= 0` and `headingDeg` is a whole number from 0 to 359 | The contract's example includes them, but not every device reports them |
| Coordinates | Stored as `DECIMAL(9,6)` (about 0.1 m precision) | Exact comparisons, no float drift |
| Unknown device | Created automatically on the first position | The contract has no device endpoint |
| OData date literals | Both `occurredAt ge 2025-01-15T00:00:00Z` (OData standard) and `occurredAt ge '2025-01-15T00:00:00Z'` (as written in the brief) are accepted | The brief uses both forms. A small middleware unquotes valid quoted dates; invalid ones still return 400 |
| Query responses | Include `@odata.context` in addition to `value` / `@odata.count` | Standard OData output |
| `$top` | 0 to 1000 is valid; above 1000, negative or non-numeric returns 400 | Protects the service from unbounded queries |
| `$orderby` | Only `occurredAt` | That is all the contract specifies; sorting on other columns would need extra indexes |
| Auth | Every endpoint except `GET /health` needs `X-Api-Key` (compared in constant time) | `/health` is used by the pipeline's readiness probe |

## What I would add with more time
- Contract tests generated from an OpenAPI document, and a JSON-schema check of `$metadata`.
- Run against a containerised build of the API (`docker compose` service) so local runs need only Docker.
- Performance smoke tests (k6) for the high-throughput ingestion path.

## Use of AI

<!-- Personalise this section before submitting: describe your own review in your words. -->

I used AI (Devin, by Cognition) as a pair programmer for the test automation framework. I agreed the plan with it first:
the tech stack, the test structure and the data-isolation strategy. Then I reviewed every change and ran the suite locally
against SQL Server in Docker.

No API was provided, so I also used it to scaffold the small .NET API the suite runs against. That API is only the test
target; the deliverable is the framework below.

**Where AI helped on the framework:**
- **Collection design:** folders per endpoint and concern, shared helpers (`helpers(pm)`) instead of copied scripts, and
  expected values derived from the seed data rather than hard-coded.
- **Data-driven boundaries:** moving the handwritten boundary requests to a JSON data file (52 cases) run with Newman `-d`,
  first as CSV, then as JSON so that `null`, booleans and omitted fields keep their real types.
- **Runner and pipeline:** the Node runner (seed, Newman passes, cleanup in `finally`), the Azure DevOps YAML, and a
  GitHub Actions copy to prove the same steps pass on a hosted Ubuntu agent.

**Issues found and fixed during review:**
- **Newman's JUnit reporter keeps only the last iteration** of a data-driven run, so failing boundary cases would have
  been missing from the CI results. A small writer (`scripts/junit-iterations.js`) now writes one result per case.
- **False passes:** a conversion bug broke the run-ID placeholder in two boundary cases, which then passed for the wrong
  reason. I only caught it by checking that each test fails for the reason it claims.
- **Run IDs in manual runs:** an empty `runId` in the Postman environment overrode the generated one, so re-runs collided
  with 409.
- **Cleanup guarantees:** a failure while writing the boundary JUnit file skipped cleanup; teardown now always runs.
- **Secrets:** the Newman JSON reporter would have written the API key to the artifacts, and an example command put the
  key in shell history. Both were removed, and the HTML report excludes the header.
- **Test bugs:** a quoting bug in a generated assertion and floating-point arithmetic in payloads (`-25.7479 - 0.01`).

**Rejected suggestions and alternatives:**
- A Postman mock server as the target: it cannot test OData behaviour or persistence.
- Running SQL via `sqlcmd` in pipeline steps only: not cross-platform, and teardown is not guaranteed on failure.
- A custom JUnit-based HTML report replacing htmlextra: it worked, but it was more code than the assignment needs.
