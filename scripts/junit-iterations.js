'use strict';
// Minimal JUnit writer for data-driven (multi-iteration) Newman runs.
// Newman's built-in junit reporter keeps only the last iteration of each request,
// so earlier CSV rows (and their failures) would be missing from the published results.
const fs = require('fs');

const xmlEscape = (value) => String(value).replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));

function writeIterationJunit(summary, file) {
  const scriptErrors = summary.run.failures.filter((f) => f.error && f.error.name !== 'AssertionError');
  // pm.sendRequest calls add the same execution object again, so de-duplicate.
  const suites = [...new Set(summary.run.executions)].map((execution) => {
    const iteration = execution.cursor.iteration;
    const assertions = execution.assertions || [];
    const label = assertions.map((a) => /^\[(.+?)\] /.exec(a.assertion)).find(Boolean);
    const name = `${execution.item.name} - iteration ${iteration + 1}${label ? ` [${label[1]}]` : ''}`;
    const errors = [
      ...(execution.requestError ? [execution.requestError] : []),
      ...scriptErrors.filter((f) => f.cursor.iteration === iteration && f.source && f.source.id === execution.item.id).map((f) => f.error),
    ];
    const cases = [
      ...assertions.map((a) => {
        const body = a.error ? `<failure type="AssertionFailure" message="${xmlEscape(a.error.message)}"/>` : a.skipped ? '<skipped/>' : '';
        return `    <testcase name="${xmlEscape(a.assertion)}" classname="${xmlEscape(name)}">${body}</testcase>`;
      }),
      ...errors.map((e) => `    <testcase name="${xmlEscape(e.name || 'Error')}" classname="${xmlEscape(name)}"><error message="${xmlEscape(e.message)}"/></testcase>`),
    ];
    const failures = assertions.filter((a) => a.error).length;
    const time = ((execution.response && execution.response.responseTime) || 0) / 1000;
    return `  <testsuite name="${xmlEscape(name)}" tests="${cases.length}" failures="${failures}" errors="${errors.length}" time="${time.toFixed(3)}">\n${cases.join('\n')}\n  </testsuite>`;
  });
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<testsuites name="${xmlEscape(summary.collection.name)}">\n${suites.join('\n')}\n</testsuites>\n`;
  fs.writeFileSync(file, xml);
}

module.exports = { writeIterationJunit };
