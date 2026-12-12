'use strict';
// Builds one self-contained HTML report from JUnit XML, laid out like the Playwright HTML report:
// status filters, search, one row per request grouped by folder, and a detail view per request
// listing its assertions and errors. Usage: node scripts/junit-html.js [junit.xml ...]
// (default: every junit*.xml in REPORTS_DIR, written to REPORTS_DIR/index.html).
const fs = require('fs');
const path = require('path');

const ENTITIES = { lt: '<', gt: '>', amp: '&', apos: "'", quot: '"' };
const decode = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => {
  if (e[0] !== '#') return ENTITIES[e] ?? m;
  return String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
});

// Minimal reader for the JUnit subset of XML: elements, attributes, text and CDATA.
function parseXml(xml) {
  const root = { name: '#document', attrs: {}, children: [], text: '' };
  const stack = [root];
  const token = /<!\[CDATA\[([\s\S]*?)\]\]>|<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>|<\/([\w:.-]+)\s*>|<([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  let m;
  while ((m = token.exec(xml))) {
    const top = stack[stack.length - 1];
    if (m[1] !== undefined) top.text += m[1];
    else if (m[2]) { if (stack.length > 1) stack.pop(); }
    else if (m[3]) {
      const attrs = {};
      for (const a of m[4].matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[a[1]] = decode(a[2] ?? a[3]);
      const el = { name: m[3], attrs, children: [], text: '' };
      top.children.push(el);
      if (!m[5]) stack.push(el);
    } else if (m[6] !== undefined) top.text += decode(m[6]);
  }
  return root;
}

const findAll = (el, name, out = []) => {
  for (const child of el.children) {
    if (child.name === name) out.push(child);
    findAll(child, name, out);
  }
  return out;
};

// Newman's junit reporter writes one CDATA line per fact; keep only what the report doesn't already show
// (in practice the stack location of the failed assertion).
const REDUNDANT = /^(Failed \d+ times|Collection JSON ID:|Collection name:|Request name:|Test description:|Error message:)/;
function details(text, message) {
  const known = new Set(message.split('\n').map((l) => l.trim().replace(/\.$/, '')));
  return text.split('\n')
    .map((l) => l.trim().replace(/^(Stacktrace: )?(AssertionError: )?/, ''))
    .filter((l) => l && !REDUNDANT.test(l) && !known.has(l.replace(/\.$/, '')))
    .join('\n');
}

// One test per <testsuite> (a Newman request execution); its <testcase>s are the assertions.
// Suite names look like "folder / request" or, for data-driven runs, "folder / request - iteration N [case]" (junit-writer.js).
function readTests(file) {
  const doc = parseXml(fs.readFileSync(file, 'utf8'));
  const fileName = path.basename(file);
  const fileTime = fs.statSync(file).mtime.toISOString();
  return findAll(doc, 'testsuite').map((suite) => {
    const fullName = suite.attrs.name || fileName;
    const sep = fullName.indexOf(' / ');
    const group = sep >= 0 ? fullName.slice(0, sep) : path.basename(file, '.xml');
    let title = sep >= 0 ? fullName.slice(sep + 3) : fullName;
    let iteration = null;
    let caseName = null;
    const it = /^(.*) - iteration (\d+)(?: \[(.+)\])?$/.exec(title);
    if (it) [, title, iteration, caseName] = [it[0], it[1], Number(it[2]), it[3] || null];
    const prefix = caseName ? `[${caseName}] ` : null;
    const steps = suite.children.filter((c) => c.name === 'testcase').map((tc) => {
      const problem = tc.children.find((c) => c.name === 'failure' || c.name === 'error');
      let name = tc.attrs.name || '';
      if (prefix && name.startsWith(prefix)) name = name.slice(prefix.length);
      const message = problem ? problem.attrs.message || problem.attrs.type || problem.name : '';
      return {
        name,
        status: problem ? 'failed' : tc.children.some((c) => c.name === 'skipped') ? 'skipped' : 'passed',
        error: problem ? { message, details: details(problem.text, message) } : null,
      };
    });
    const output = (tag) => suite.children.filter((c) => c.name === tag).map((c) => c.text.trim()).filter(Boolean).join('\n');
    const systemErr = output('system-err');
    // junit-writer.js writes the HTTP exchange to <system-out> as "----- request -----" / "----- response -----" blocks.
    const exchange = /^----- request -----\n([\s\S]*?)\n*----- response -----\n?([\s\S]*)$/.exec(output('system-out'));
    // Newman writes <system-err> for request and script errors and counts them in errors="N"; other output is just a log.
    const errored = Number(suite.attrs.errors) > 0 || Number(suite.attrs.failures) > 0;
    const failed = steps.some((s) => s.status === 'failed') || (systemErr && errored);
    const skipped = steps.length > 0 && steps.every((s) => s.status === 'skipped');
    return {
      group,
      title,
      caseName,
      iteration,
      file: fileName,
      status: failed ? 'failed' : skipped ? 'skipped' : 'passed',
      duration: Math.round((parseFloat(suite.attrs.time) || 0) * 1000),
      timestamp: suite.attrs.timestamp || fileTime,
      systemErr,
      request: exchange ? exchange[1] : null,
      response: exchange ? exchange[2] : null,
      steps,
    };
  });
}

function buildReport(files, title) {
  const tests = files.flatMap(readTests).map((t, i) => ({ id: i + 1, ...t }));
  const count = (status) => tests.filter((t) => t.status === status).length;
  return {
    title,
    files: files.map((f) => path.basename(f)),
    startedAt: tests.map((t) => t.timestamp).sort()[0] || new Date().toISOString(),
    stats: {
      tests: tests.length,
      passed: count('passed'),
      failed: count('failed'),
      skipped: count('skipped'),
      assertions: tests.reduce((n, t) => n + t.steps.length, 0),
      failedAssertions: tests.reduce((n, t) => n + t.steps.filter((s) => s.status === 'failed').length, 0),
    },
    tests,
  };
}

const htmlEscape = (s) => String(s).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
// Safe inside <script>: no "</script>" or HTML comment can be formed by the data.
const scriptJson = (value) => JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

function writeJunitHtml(files, out, { title = 'Tracker Positions API' } = {}) {
  const report = buildReport(files, title);
  const html = fs.readFileSync(path.join(__dirname, 'junit-html.template.html'), 'utf8')
    .replace('{{title}}', () => htmlEscape(title))
    .replace('{{data}}', () => scriptJson(report));
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, html);
  return report;
}

if (require.main === module) {
  const reportsDir = path.resolve(__dirname, '..', require('./config').reportsDir);
  const args = process.argv.slice(2);
  const files = args.length
    ? args.map((f) => path.resolve(f))
    : fs.readdirSync(reportsDir).filter((f) => /^junit.*\.xml$/.test(f))
      .sort((a, b) => a.length - b.length || a.localeCompare(b)) // junit.xml (main suite) first
      .map((f) => path.join(reportsDir, f));
  if (!files.length) {
    console.error(`No junit*.xml files found in ${reportsDir}. Run npm test first.`);
    process.exit(1);
  }
  const out = path.join(reportsDir, 'index.html');
  const { stats } = writeJunitHtml(files, out);
  console.log(`[report] ${out}: ${stats.tests} requests (${stats.failed} failed), ${stats.assertions} assertions (${stats.failedAssertions} failed)`);
}

module.exports = { writeJunitHtml, readTests };
