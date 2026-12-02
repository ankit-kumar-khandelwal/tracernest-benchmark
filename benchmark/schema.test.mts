import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parseHistory, parseReport } from './schema.mts';
import { describe } from './statistics.mts';
import { configureCases } from './configuration.mts';
import { samplesCsv } from '../src/exports.mts';

function latest() { return parseReport(JSON.parse(readFileSync('public/benchmarks/latest.json', 'utf8'))); }

test('parses current evidence and rejects unsupported schema, unsafe link, invalid metric and traversal', () => {
  const report = latest();
  assert(report.results.some(row => row.status === 'passed'));
  assert.throws(() => parseReport({ ...report, schemaVersion: 99 }), /schema/);
  assert.throws(() => parseReport({ ...report, environment: { ...report.environment, runUrl: 'javascript:void(0)' } }), /metadata/);
  const row = report.results.find(result => result.status === 'passed')!;
  const results = [...report.results];
  results[results.indexOf(row)] = { ...row, metrics: { ...row.metrics, missing: row.metrics!.operationsPerSecond } };
  assert.throws(() => parseReport({ ...report, results }), /measurements/);
  assert.throws(() => parseHistory([{ ...report, path: '../latest.json' }]), /index/);
});

test('preserves failed partial samples and requires reasons for unavailable measurements', () => {
  const report = latest();
  const measured = report.results.find(row => row.status === 'passed')!;
  const { metrics: _metrics, ...row } = measured;
  const failed = { ...row, status: 'failed', reason: 'Workload failed.', samples: row.samples!.slice(0, 1) };
  assert.equal(parseReport({ ...report, results: [failed], targeted: true }).results[0].status, 'failed');
  assert.throws(() => parseReport({ ...report, results: [{ ...failed, reason: undefined }], targeted: true }), /measurements/);
});

test('describes real zero and rejects missing observations without fabricating CV', () => {
  assert.deepEqual(describe([0, 0]), { min: 0, max: 0, mean: 0, median: 0, variance: 0, standardDeviation: 0 });
  assert.throws(() => describe([]), /finite/);
  assert.throws(() => describe([Infinity]), /finite/);
});

test('scope-limits overrides and quotes raw CSV text safely', () => {
  const report = latest();
  const original = report.results.find(row => typeof row.parameters?.cap === 'number')!;
  assert.equal(configureCases([original], { [original.id]: { cap: 100 } })[0].parameters?.cap, 100);
  assert.throws(() => configureCases([original], { [original.id]: { cap: -1 } }), /Invalid/);
  const csv = samplesCsv(report, [{ ...original, target: '=FORMULA()', status: 'skipped', samples: undefined, reason: 'Not available' }]);
  assert(csv.includes('"\'=FORMULA()"'));
  assert(csv.includes('"skipped"'));
});

