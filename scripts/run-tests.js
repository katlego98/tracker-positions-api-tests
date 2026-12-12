'use strict';
// Test runner: cleanup -> seed -> Newman -> cleanup (always).
// Exit code is non-zero when any assertion fails or the run errors, so CI fails the build.
const fs = require('fs');
const path = require('path');
const newman = require('newman');
const config = require('./config');
const db = require('./db');

const ROOT = path.join(__dirname, '..');
const COLLECTION = path.join(ROOT, 'postman', 'TrackerPositions.postman_collection.json');
const ENVIRONMENT = path.join(ROOT, 'postman', 'local.postman_environment.json');

// Short, unique id used to tag seed rows and prefix ids created by the tests.
const runId = process.env.TEST_RUN_ID || Date.now().toString(36);

function runNewman() {
  const reportsDir = path.resolve(ROOT, config.reportsDir);
  fs.mkdirSync(reportsDir, { recursive: true });

  return new Promise((resolve, reject) => {
    newman.run(
      {
        collection: COLLECTION,
        environment: ENVIRONMENT,
        // Secrets/URLs are injected at runtime and never stored in the environment file.
        envVar: [
          { key: 'baseUrl', value: config.baseUrl },
          { key: 'apiKey', value: config.apiKey },
          { key: 'runId', value: runId },
        ],
        reporters: ['cli', 'junit', 'htmlextra'],
        reporter: {
          junit: { export: path.join(reportsDir, 'junit.xml') },
          htmlextra: {
            export: path.join(reportsDir, 'report.html'),
            title: 'Tracker Positions API - Test Report',
            browserTitle: 'Tracker Positions API tests',
            showEnvironmentData: false,
            // Keep request/response details for debugging, but never write the API key to artifacts.
            skipHeaders: 'X-Api-Key',
            skipEnvironmentVars: ['apiKey'],
            skipGlobalVars: ['apiKey'],
          },
        },
        timeoutRequest: 10000,
      },
      (err, summary) => (err ? reject(err) : resolve(summary)),
    );
  });
}

async function main() {
  console.log(`Test run ${runId} against ${config.baseUrl}`);
  let exitCode = 1;
  try {
    console.log('[setup] removing leftover test data');
    await db.cleanup();
    console.log('[setup] seeding test data');
    await db.seed(runId);

    const summary = await runNewman();
    const { failures } = summary.run;
    const { assertions, requests } = summary.run.stats;
    console.log(`[result] requests: ${requests.total}, assertions: ${assertions.total}, failed assertions: ${assertions.failed}, total failures (incl. script errors): ${failures.length}`);
    exitCode = failures.length > 0 || summary.error ? 1 : 0;
  } catch (err) {
    console.error(`[error] ${err.stack || err.message}`);
  } finally {
    try {
      console.log('[teardown] removing test data');
      const [remaining] = await db.cleanup();
      console.log(`[teardown] remaining test rows: ${JSON.stringify(remaining)}`);
    } catch (err) {
      console.error(`[teardown] cleanup failed: ${err.message}`);
      exitCode = 1;
    }
  }
  process.exitCode = exitCode;
}

main();
