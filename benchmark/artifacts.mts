import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseHistory, parseRegression, parseReport } from './schema.mts';
import { summarize } from './measure.mts';
import { comparisons } from './reports.mts';
import type { Report } from './model.mts';

const digest = (input: Buffer) => createHash('sha256').update(input).digest('hex');
const readJson = async (path: string) => JSON.parse(await readFile(path, 'utf8')) as unknown;
const staticFiles = ['history.json', 'latest.json', 'summary.md', 'environment.json', 'comparison.json', 'regression.json'];

function verifyAggregates(report: Report) {
  assert(!report.targeted && report.results.some(row => row.status === 'passed'), 'Report is not a complete publication');
  for (const row of report.results) {
    assert(row.status !== 'failed', 'Failed workload in a publication');
    if (row.status !== 'passed') continue;
    const expected = summarize(row.samples!);
    assert.deepEqual(Object.keys(row.metrics!).sort(), Object.keys(expected).sort(), row.id);
    for (const [metric, recorded] of Object.entries(row.metrics!)) {
      for (const [statistic, value] of Object.entries(recorded)) {
        assert.equal(value, expected[metric][statistic as keyof typeof recorded], row.id + ' ' + metric + ' ' + statistic);
      }
    }
  }
}

async function validateBundle(root: string) {
  const history = parseHistory(await readJson(join(root, 'history.json')));
  assert(history.length > 0);
  const latest = parseReport(await readJson(join(root, 'latest.json')));
  const archived = await readdir(join(root, 'runs'));
  assert.equal(archived.length, history.length);
  for (const reference of history) {
    const report = parseReport(await readJson(join(root, reference.path)));
    assert.equal(report.id, reference.id);
    assert.equal(report.profile, reference.profile);
    assert.equal(report.version, reference.version);
    assert.equal(report.generatedAt, reference.generatedAt);
    verifyAggregates(report);
  }
  assert.equal(history[0].id, latest.id);
  assert.equal(digest(await readFile(join(root, 'latest.json'))), digest(await readFile(join(root, history[0].path))));
  assert.equal(parseRegression(await readJson(join(root, 'regression.json'))).runId, latest.id);
  const compare = await readJson(join(root, 'comparison.json'));
  const environment = await readJson(join(root, 'environment.json')) as { benchmarkRunId?: unknown };
  assert.deepEqual(compare, JSON.parse(JSON.stringify({
    runId: latest.id, comparisons: comparisons(latest),
    competitors: latest.results.filter(row => row.category === 'comparison'),
  })), 'Comparison artifact does not match measured results');
  assert.equal(environment?.benchmarkRunId, latest.id);
  assert((await readFile(join(root, 'summary.md'), 'utf8')).startsWith('# TracerNest benchmark'));
  const versions = [...new Set(history.map(run => run.version))];
  for (const version of versions) {
    const entries = parseHistory(await readJson(join(root, 'versions', version + '.json')));
    assert.deepEqual(entries, history.filter(run => run.version === version));
  }
  const files = [...staticFiles, ...history.map(run => run.path), ...versions.map(version => 'versions/' + version + '.json')];
  return { latest, files };
}

const output = process.argv[2] ? resolve(process.argv[2]) : undefined;
const root = output ?? resolve('public');
const directory = join(root, 'benchmarks');
const { latest, files } = await validateBundle(directory);
if (output) {
  const artifacts = await Promise.all(files.map(async path => {
    const bytes = await readFile(join(directory, path));
    return { path, bytes: bytes.length, sha256: digest(bytes) };
  }));
  const manifest = { schemaVersion: 1, reportSchemaVersion: 2, latest: latest.id, artifacts };
  await writeFile(join(directory, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  for (const item of artifacts) assert.equal(digest(await readFile(join(directory, item.path))), item.sha256);
  const pagePath = join(output, 'index.html');
  const html = await readFile(pagePath, 'utf8');
  const measured = latest.results.filter(row => row.status === 'passed').length;
  await writeFile(pagePath, html.replace('<p id="published-summary"></p>',
    '<p id="published-summary">TracerNest ' + latest.version + ' measured ' + measured + ' of ' + latest.results.length +
    ' planned workloads in the ' + latest.profile + ' profile. Results include coverage and raw sample downloads.</p>'));
}
console.log('Validated immutable archives, indexes and aggregates for', latest.id);

