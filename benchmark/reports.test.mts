import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { catalog } from './catalog.mts';
import { distribution, summarize } from './measure.mts';
import { profiles, type Case, type Report } from './model.mts';
import { comparable, comparisons, publish, regressions, validate } from './reports.mts';

const base: Case = { id: 'http/baseline/application', category: 'http', workload: 'baseline', operations: 10, target: 'application' };
const monitored: Case = { ...base, id: 'http/baseline/tracernest-logger', target: 'tracernest-logger', baseline: base.id };
const cases = [base, monitored];

function fixture(id: string, version = '2.0.1'): Report {
  return {
    schemaVersion: 2, methodology: 2, id, version, profile: 'quick', generatedAt: '2026-01-01T00:00:00.000Z',
    versions: { 'tracernest-logger': version, express: '5.0.0' }, sourceFingerprint: 'a'.repeat(64),
    settings: { warmups: 1, iterations: 2, gc: true },
    environment: { node: 'v24', v8: '14', platform: 'linux', release: '1', arch: 'x64', cpu: 'test',
      logicalCpus: 2, availableCpus: 2, memoryBytes: 1024, runner: null, runnerImage: null, commit: null, runId: null, runUrl: null },
    results: cases.map((spec, index) => {
      const elapsedMs = index === 0 ? 10 : 20;
      const sample = { operations: 10, elapsedMs, operationsPerSecond: 10000 / elapsedMs, latencyMeanMs: elapsedMs / 10 };
      const samples = [sample, sample];
      return { ...spec, status: 'passed', samples, metrics: summarize(samples) };
    }),
  };
}

test('aggregates median, range and population standard deviation', () => {
  assert.deepEqual(distribution([8, 2, 4, 6]), { min: 2, max: 8, median: 5, standardDeviation: Math.sqrt(5), mean: 5, variance: 5, coefficientOfVariation: Math.sqrt(5) / 5 });
});

test('profiles have unique cases and matched HTTP baselines', () => {
  for (const profile of profiles) {
    const suite = catalog(profile);
    assert(suite.length > 0);
    assert.equal(new Set(suite.map(row => row.id)).size, suite.length);
    for (const row of suite) if (row.baseline) assert(suite.some(other => other.id === row.baseline));
  }
});

test('pairs only declared baselines and rejects different runner fingerprints', () => {
  const report = fixture('00000000-0000-0000-0000-000000000001');
  const older = fixture('00000000-0000-0000-0000-000000000002', '2.0.0');
  assert.equal(comparisons(report)[0].throughputDegradationPercent, 50);
  assert.equal(comparisons(report)[0].additionalLatencyMs, 1);
  assert(comparable(report, older));
  assert.equal(regressions(report, [older]).results.length, 1);
  older.environment.runnerImage = 'different';
  assert(!comparable(report, older));
  assert.equal(regressions(report, [older]).results.length, 0);
});

test('publishes required files, preserves immutable history and rejects invalid candidates', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tracernest-report-test-'));
  try {
    const first = fixture('00000000-0000-0000-0000-000000000001');
    const second = fixture('00000000-0000-0000-0000-000000000002', '2.0.2');
    validate(first, cases);
    await publish(dir, first, cases);
    const original = await readFile(join(dir, 'runs', first.id + '.json'), 'utf8');
    await publish(dir, second, cases);
    const latest = await readFile(join(dir, 'latest.json'), 'utf8');
    assert.equal(JSON.parse(latest).id, second.id);
    assert.equal(JSON.parse(await readFile(join(dir, 'history.json'), 'utf8')).length, 2);
    for (const name of ['summary.md', 'comparison.json', 'regression.json', 'environment.json', 'versions/2.0.2.json']) {
      assert((await readFile(join(dir, name), 'utf8')).length > 0);
    }
    const invalid = fixture('00000000-0000-0000-0000-000000000003');
    invalid.results[1].status = 'failed';
    await assert.rejects(publish(dir, invalid, cases));
    invalid.results[1].status = 'passed';
    invalid.results[1].samples![0].operationsPerSecond = Infinity;
    await assert.rejects(publish(dir, invalid, cases));
    await assert.rejects(publish(dir, first, cases));
    assert.equal(await readFile(join(dir, 'latest.json'), 'utf8'), latest);
    assert.equal(await readFile(join(dir, 'runs', first.id + '.json'), 'utf8'), original);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

