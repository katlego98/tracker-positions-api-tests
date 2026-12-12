'use strict';
// JUnit writer for both Newman passes, used instead of Newman's built-in junit reporter because that reporter
// keeps only the last iteration of each request (losing data-driven cases) and has no request/response details.
// Each request execution becomes a <testsuite>, each assertion a <testcase>, and the HTTP exchange goes in <system-out>.
const fs = require('fs');

const MAX_BODY = 20000;
const xmlEscape = (value) => String(value).replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));
// Characters XML 1.0 does not allow, even in CDATA.
const xmlSafe = (text) => String(text).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '');
const cdata = (text) => `<![CDATA[${xmlSafe(text).replace(/]]>/g, ']]]]><![CDATA[>')}]]>`;

function formatBody(text) {
  if (!text) return '';
  let out = text;
  try { out = JSON.stringify(JSON.parse(text), null, 2); } catch { /* not JSON: keep as is */ }
  return out.length > MAX_BODY ? `${out.slice(0, MAX_BODY)}\n… (${out.length - MAX_BODY} more characters)` : out;
}

const headerLines = (headers) => (headers ? headers.all() : [])
  .filter((h) => !h.disabled)
  .map((h) => `${h.key}: ${h.value}`);

function exchange(execution, secrets) {
  const { request, response } = execution;
  if (!request) return '';
  const lines = ['----- request -----', `${request.method} ${request.url.toString()}`, ...headerLines(request.headers)];
  const body = request.body && !request.body.isEmpty() ? formatBody(request.body.toString()) : '';
  if (body) lines.push('', body);
  lines.push('', '----- response -----');
  if (response) {
    lines.push(`${response.code} ${response.reason ? response.reason() : response.status || ''} · ${response.responseTime} ms`.replace('  ', ' '));
    lines.push(...headerLines(response.headers));
    const text = formatBody(response.text());
    if (text) lines.push('', text);
  } else {
    lines.push(execution.requestError ? `No response: ${execution.requestError.message}` : 'No response');
  }
  // The API key is injected at runtime; never write it to a report.
  return secrets.filter(Boolean).reduce((out, s) => out.split(s).join('[redacted]'), lines.join('\n'));
}

function writeJunit(summary, file, { secrets = [] } = {}) {
  // run.failures also lists request errors and assertion failures (at: "request", "assertion:N ..."), which the
  // execution already carries; keep only script errors so nothing is reported twice.
  const scriptErrors = summary.run.failures.filter((f) => f.error && !/^(request|assertion)/.test(f.at || ''));
  const started = new Date(summary.run.timings.started || Date.now()).toISOString();
  const multiIteration = summary.run.stats.iterations.total > 1;
  const suites = summary.run.executions.map((execution) => {
    const iteration = execution.cursor.iteration;
    const assertions = execution.assertions || [];
    const label = assertions.map((a) => /^\[(.+?)\] /.exec(a.assertion)).find(Boolean);
    const folder = typeof execution.item.parent === 'function' && execution.item.parent();
    // "folder / request", plus " - iteration N [case]" for data-driven runs; junit-html.js parses this.
    const name = `${folder && folder.name ? `${folder.name} / ` : ''}${execution.item.name}`
      + (multiIteration ? ` - iteration ${iteration + 1}${label ? ` [${label[1]}]` : ''}` : '');
    const errors = [
      ...(execution.requestError ? [execution.requestError] : []),
      ...scriptErrors.filter((f) => f.cursor.iteration === iteration && f.source && f.source.id === execution.item.id).map((f) => f.error),
    ];
    const cases = [
      ...assertions.map((a) => {
        const body = a.error
          ? `<failure type="AssertionFailure" message="${xmlEscape(a.error.message)}">${cdata(a.error.stack || a.error.message)}</failure>`
          : a.skipped ? '<skipped/>' : '';
        return `    <testcase name="${xmlEscape(a.assertion)}" classname="${xmlEscape(name)}">${body}</testcase>`;
      }),
      ...errors.map((e) => `    <testcase name="${xmlEscape(e.name || 'Error')}" classname="${xmlEscape(name)}"><error message="${xmlEscape(e.message)}"/></testcase>`),
    ];
    const failures = assertions.filter((a) => a.error).length;
    const time = ((execution.response && execution.response.responseTime) || 0) / 1000;
    const out = exchange(execution, secrets);
    return `  <testsuite name="${xmlEscape(name)}" tests="${cases.length}" failures="${failures}" errors="${errors.length}" time="${time.toFixed(3)}" timestamp="${started}">\n${cases.join('\n')}${out ? `\n    <system-out>${cdata(out)}</system-out>` : ''}\n  </testsuite>`;
  });
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<testsuites name="${xmlEscape(summary.collection.name)}">\n${suites.join('\n')}\n</testsuites>\n`;
  fs.writeFileSync(file, xml);
}

module.exports = { writeJunit };
