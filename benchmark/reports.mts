import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { link, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { profiles, versionPattern, type Delta, type Report, type Result, type RunReference } from './model.mts';
import { summarize } from './measure.mts';
import type { Case } from './model.mts';
import { parseReport } from './schema.mts';
import { compatibilityReasons, matchingWorkload } from './compatibility.mts';

const idPattern = /^[0-9a-f-]{36}$/;

export async function readJson<T>(file: string): Promise<T | undefined> {
  try { return JSON.parse(await readFile(file, 'utf8')) as T; }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
}

async function writeAtomic(path: string, contents: string, immutable = false) {
  await mkdir(dirname(path), { recursive: true });
  const temporary = path + '.' + randomUUID() + '.tmp';
  try {
    await writeFile(temporary, contents, { flag: 'wx' });
    if (immutable) await link(temporary, path);
    else await rename(temporary, path);
  }
  finally { await rm(temporary, { force: true }); }
}

export const writeJson = (path: string, data: unknown) => writeAtomic(path, JSON.stringify(data, null, 2) + '\n');

export function validate(report: Report, expected: Case[]) {
  parseReport(report);
  assert.equal(report.schemaVersion, 2);
  assert(idPattern.test(report.id) && versionPattern.test(report.version));
  assert(Number.isFinite(Date.parse(report.generatedAt)));
  assert(profiles.includes(report.profile) && expected.length > 0);
  assert.equal(report.version, report.versions['tracernest-logger']);
  assert(report.environment.node && report.environment.cpu && report.environment.memoryBytes > 0);
  assert(report.settings.warmups >= 1 && report.settings.iterations >= 2);
  assert.equal(report.results.length, expected.length);
  assert.equal(new Set(report.results.map(result => result.id)).size, expected.length);
  for (const [i, result] of report.results.entries()) {
    const { status, reason, samples, metrics, ...spec } = result;
    assert.deepEqual(spec, expected[i]);
    if (spec.unavailable) {
      assert.equal(status, spec.unavailable.status);
      assert.equal(reason, spec.unavailable.reason);
      assert(!samples && !metrics);
      continue;
    }
    assert.equal(status, 'passed', result.id);
    assert(samples && samples.length === report.settings.iterations);
    for (const sample of samples) {
      assert(Object.values(sample).every(Number.isFinite));
      assert(sample.elapsedMs > 0 && Number.isInteger(sample.operations) && sample.operations > 0 && sample.operationsPerSecond > 0);
      assert.equal(sample.operationsPerSecond, sample.operations * 1000 / sample.elapsedMs);
    }
    assert.deepEqual(metrics, summarize(samples));
  }
  assert(report.results.some(result => result.status === 'passed'));
}

function delta(result: Result, baseline: Result): Delta {
  const changes: Record<string, number> = {};
  for (const [key, value] of Object.entries(result.metrics!)) {
    const original = baseline.metrics![key]?.median;
    if (original !== undefined) changes[key] = value.median - original;
  }
  const throughputChangePercent = changes.operationsPerSecond / baseline.metrics!.operationsPerSecond.median * 100;
  return { id: result.id, baseline: baseline.id, throughputChangePercent,
    throughputDegradationPercent: -throughputChangePercent,
    additionalLatencyMs: changes.latencyMeanMs, changes };
}

export function comparisons(report: Report) {
  return report.results.flatMap(result => {
    const baseline = report.results.find(row => row.id === result.baseline);
    return result.metrics && baseline?.metrics ? [delta(result, baseline)] : [];
  });
}

export function comparable(a: Report, b: Report) {
  return a.version !== b.version && compatibilityReasons(a, b).length === 0;
}

export function regressions(report: Report, previous: Report[]) {
  const baseline = previous.find(candidate => comparable(report, candidate));
  return {
    baselineRun: baseline?.id ?? null,
    reason: baseline ? null : 'No prior release with matching methodology, profile, settings, package versions and runner fingerprint.',
    results: baseline ? report.results.flatMap(result => {
      const earlier = baseline.results.find(row => matchingWorkload(result, row));
      return result.target === 'tracernest-logger' && result.metrics && earlier?.metrics
        ? [{ ...delta(result, earlier), runId: baseline.id }] : [];
    }) : [],
  };
}

export async function publish(directory: string, report: Report, expected: Case[]) {
  validate(report, expected);
  await mkdir(directory, { recursive: true });
  const lock = join(directory, '.publish-lock');
  await mkdir(lock);
  try {
    const historyFile = join(directory, 'history.json');
    const history = await readJson<RunReference[]>(historyFile) ?? [];
    assert(history.every(row => idPattern.test(row.id) && row.path === 'runs/' + row.id + '.json'));
    assert(!history.some(row => row.id === report.id));
    const reference: RunReference = { id: report.id, generatedAt: report.generatedAt, version: report.version,
      profile: report.profile, path: 'runs/' + report.id + '.json' };
    const baselineCandidates: Report[] = [];
    for (const row of history) {
      if (row.version === report.version || row.profile !== report.profile) continue;
      const candidate = await readJson<Report>(join(directory, row.path));
      if (candidate?.schemaVersion === 2 && comparable(report, candidate)) {
        baselineCandidates.push(candidate);
        break;
      }
    }
    const comparison = { runId: report.id, comparisons: comparisons(report),
      competitors: report.results.filter(result => result.category === 'comparison') };
    const regression = { runId: report.id, ...regressions(report, baselineCandidates) };
    const summary = [
      '# TracerNest benchmark', '', 'Version ' + report.version + ' · ' + report.profile + ' · ' + report.generatedAt, '',
      ...(report.environment.runUrl ? ['[GitHub Actions run](' + report.environment.runUrl + ')', ''] : []),
      '| Case | Status | Median operations/s |', '| --- | --- | ---: |',
      ...report.results.map(result => '| ' + result.id + ' | ' + result.status + ' | ' +
        (result.metrics?.operationsPerSecond.median.toFixed(2) ?? 'N/A') + ' |'),
    ].join('\n') + '\n';
    await writeAtomic(join(directory, reference.path), JSON.stringify(report, null, 2) + '\n', true);
    await writeJson(join(directory, 'versions', report.version + '.json'), [reference, ...history.filter(row => row.version === report.version)]);
    await writeJson(join(directory, 'environment.json'), { benchmarkRunId: report.id, ...report.environment });
    await writeJson(join(directory, 'comparison.json'), comparison);
    await writeJson(join(directory, 'regression.json'), regression);
    await writeAtomic(join(directory, 'summary.md'), summary);
    await writeJson(historyFile, [reference, ...history]);
    await writeJson(join(directory, 'latest.json'), report);
  } finally { await rm(lock, { recursive: true, force: true }); }
}

