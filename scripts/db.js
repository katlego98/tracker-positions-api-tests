'use strict';
// SQL Server helper: runs the .sql files in db/ against the configured instance.
// Usage: node scripts/db.js <schema|seed|cleanup> [testRunId]
const fs = require('fs');
const path = require('path');
const sql = require('mssql');
const config = require('./config');

const DB_DIR = path.join(__dirname, '..', 'db');

// Splits a script on sqlcmd-style "GO" batch separators.
function splitBatches(script) {
  return script
    .split(/^\s*GO\s*;?\s*$/gim)
    .map((batch) => batch.trim())
    .filter(Boolean);
}

// Substitutes sqlcmd-style $(Name) variables so the same files also work with sqlcmd -v.
function substitute(script, variables) {
  return script.replace(/\$\((\w+)\)/g, (match, name) => {
    if (!(name in variables)) throw new Error(`No value supplied for SQL variable $(${name})`);
    return String(variables[name]).replace(/'/g, "''");
  });
}

function connectionConfig({ useMaster }) {
  const parsed = sql.ConnectionPool.parseConnectionString(config.dbConnection);
  // A single connection keeps the session state (e.g. USE <db>) across batches.
  parsed.pool = { max: 1, min: 0 };
  if (useMaster) parsed.database = 'master';
  return parsed;
}

async function runScript(fileName, { variables = {}, useMaster = false } = {}) {
  const script = substitute(fs.readFileSync(path.join(DB_DIR, fileName), 'utf8'), variables);
  const pool = await new sql.ConnectionPool(connectionConfig({ useMaster })).connect();
  const results = [];
  try {
    for (const batch of splitBatches(script)) {
      const result = await pool.request().batch(batch);
      if (result.recordset) results.push(...result.recordset);
    }
  } finally {
    await pool.close();
  }
  return results;
}

const applySchema = () => runScript('schema.sql', { useMaster: true });
const seed = (testRunId) => runScript('seed.sql', { variables: { TestRunId: testRunId } });
const cleanup = () => runScript('cleanup.sql');

module.exports = { applySchema, seed, cleanup };

if (require.main === module) {
  const [command, testRunId = `manual-${Date.now()}`] = process.argv.slice(2);
  const actions = { schema: applySchema, seed: () => seed(testRunId), cleanup };
  if (!actions[command]) {
    console.error('Usage: node scripts/db.js <schema|seed|cleanup> [testRunId]');
    process.exit(2);
  }
  actions[command]()
    .then((rows) => {
      console.log(`db ${command}: done`);
      if (rows.length) console.table(rows);
    })
    .catch((err) => {
      console.error(`db ${command} failed: ${err.message}`);
      process.exit(1);
    });
}
