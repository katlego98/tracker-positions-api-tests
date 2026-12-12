'use strict';
// Test runner: cleanup -> seed -> Newman (main suite, then data-driven boundaries) -> HTML report from JUnit -> cleanup (always).
// `--boundaries-only` (npm run test:boundaries) skips the seed and the main suite.
// Exit code is non-zero when any assertion fails or the run errors, so CI fails the build.
const fs = require('fs');
const path = require('path');
const newman = require('newman');
const config = require('./config');
const db = require('./db');
const { writeIterationJunit } = require('./junit-iterations');
const { writeJunitHtml } = require('./junit-html');

const ROOT = path.join(__dirname, '..');
const COLLECTION = path.join(ROOT, 'postman', 'TrackerPositions.postman_collection.json');
const ENVIRONMENT = path.join(ROOT, 'postman', 'local.postman_environment.json');
// The data-driven folder runs once per data case in its own pass; every other folder runs once in the main pass.
const BOUNDARY_FOLDER = '03b POST /positions - boundaries (data-driven)';
const BOUNDARY_DATA = path.join(ROOT, 'postman', 'data', 'position-boundaries.json');

// Short, unique id used to tag seed rows and prefix ids created by the tests.
const runId = process.env.TEST_RUN_ID || Date.now().toString(36);
const boundariesOnly = process.argv.includes('--boundaries-only');

const reportsDir = () => path.resolve(ROOT, config.reportsDir);
const junitFile = (reportName) => path.join(reportsDir(), `junit${reportName}.xml`);

function runNewman({ folder, iterationData, reportName, title }) {
  fs.mkdirSync(reportsDir(), { recursive: true });

  return new Promise((resolve, reject) => {
    newman.run(
      {
        collection: COLLECTION,
        environment: ENVIRONMENT,
        folder,
        ...(iterationData ? { iterationData } : {}),
        // Secrets/URLs are injected at runtime and never stored in the environment file.
        envVar: [
          { key: 'baseUrl', value: config.baseUrl },
          { key: 'apiKey', value: config.apiKey },
          { key: 'runId', value: runId },
        ],
        // Iteration runs use writeIterationJunit instead of the built-in junit reporter (see junit-iterations.js).
        reporters: iterationData ? ['cli', 'htmlextra'] : ['cli', 'junit', 'htmlextra'],
        reporter: {
          junit: { export: junitFile(reportName) },
          htmlextra: {
            export: path.join(reportsDir(), `report${reportName}.html`),
            title: `Tracker Positions API - ${title}`,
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
      (err, summary) => {
        if (err) return reject(err);
        try {
          if (iterationData) writeIterationJunit(summary, junitFile(reportName));
        } catch (writeErr) {
          return reject(writeErr);
        }
        return resolve(summary);
      },
    );
  });
}

async function main() {
  console.log(`Test run ${runId} against ${config.baseUrl}`);
  let exitCode = 1;
  let passes = [];
  try {
    console.log('[setup] removing leftover test data');
    await db.cleanup();
    if (!boundariesOnly) {
      console.log('[setup] seeding test data');
      await db.seed(runId);
    }

    const mainFolders = JSON.parse(fs.readFileSync(COLLECTION, 'utf8')).item
      .map((f) => f.name)
      .filter((name) => name !== BOUNDARY_FOLDER);
    const allPasses = [
      { label: 'main suite', folder: mainFolders, reportName: '', title: 'Test Report' },
      { label: 'boundary cases', folder: BOUNDARY_FOLDER, iterationData: BOUNDARY_DATA, reportName: '-boundaries', title: 'Boundary Test Report' },
    ];
    passes = boundariesOnly ? allPasses.filter((p) => p.iterationData) : allPasses;
    // Files from an earlier run must not end up in this run's HTML report, even if a pass never runs.
    passes.forEach((p) => fs.rmSync(junitFile(p.reportName), { force: true }));
    let failed = false;
    for (const pass of passes) {
      console.log(`[newman] ${pass.label}`);
      const summary = await runNewman(pass);
      const { failures } = summary.run;
      const { assertions, requests } = summary.run.stats;
      console.log(`[result] ${pass.label}: requests: ${requests.total}, assertions: ${assertions.total}, failed assertions: ${assertions.failed}, total failures (incl. script errors): ${failures.length}`);
      failed = failed || failures.length > 0 || Boolean(summary.error);
    }
    exitCode = failed ? 1 : 0;
  } catch (err) {
    console.error(`[error] ${err.stack || err.message}`);
  } finally {
    try {
      const files = passes.map((p) => junitFile(p.reportName)).filter((f) => fs.existsSync(f));
      if (files.length) {
        const out = path.join(reportsDir(), 'index.html');
        const { stats } = writeJunitHtml(files, out);
        console.log(`[report] ${path.relative(ROOT, out)}: ${stats.tests} requests (${stats.failed} failed), ${stats.assertions} assertions (${stats.failedAssertions} failed)`);
      }
    } catch (err) {
      console.error(`[report] could not write the HTML report: ${err.message}`);
      exitCode = 1;
    }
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
