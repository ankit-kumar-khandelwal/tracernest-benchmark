import { profiles, versionPattern, type Delta, type Report, type RunReference } from './model.mts';

export interface RegressionArtifact { runId: string; baselineRun: string | null; reason: string | null; results: Delta[] }

export const runIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const integer = (value: unknown): value is number => finite(value) && Number.isInteger(value) && value >= 0;
const strings = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 512;
const timestamp = (value: unknown) => strings(value) && Number.isFinite(Date.parse(value));
const profile = (value: unknown) => profiles.some(item => item === value);
const optional = (value: unknown, valid: (value: unknown) => boolean) => value === undefined || valid(value);
const nullable = (value: unknown) => value === null || strings(value);
const values = (value: unknown, valid: (value: unknown) => boolean) => isObject(value) && Object.values(value).every(valid);

function distribution(value: unknown) {
  if (!isObject(value)) return false;
  const { min, median, max, standardDeviation, mean, variance, coefficientOfVariation } = value;
  return finite(min) && finite(median) && finite(max) && min <= median && median <= max &&
    finite(standardDeviation) && standardDeviation >= 0 && optional(mean, finite) &&
    optional(variance, item => finite(item) && item >= 0) && optional(coefficientOfVariation, item => finite(item) && item >= 0);
}

function sample(value: unknown) {
  return isObject(value) && Object.values(value).every(finite) && finite(value.elapsedMs) && value.elapsedMs > 0 &&
    integer(value.operations) && value.operations > 0 && finite(value.operationsPerSecond) &&
    value.operationsPerSecond === value.operations * 1000 / value.elapsedMs;
}

function validResult(value: unknown, iterations: number) {
  if (!isObject(value) || !strings(value.id) || !strings(value.category) || !strings(value.workload) ||
      !integer(value.operations) || !optional(value.target, strings) || !optional(value.baseline, strings) ||
      !optional(value.parameters, record => values(record, val => strings(val) || finite(val) || typeof val === 'boolean'))) return false;
  const { status, metrics, samples, reason } = value;
  if (status === 'passed') return Array.isArray(samples) && samples.length === iterations && samples.every(sample) &&
    isObject(metrics) && 'operationsPerSecond' in metrics && Object.entries(metrics).every(([key, value]) =>
      distribution(value) && samples.every(entry => finite(entry[key])));
  if (!strings(reason) || metrics !== undefined) return false;
  if (status === 'failed') return optional(samples, input => Array.isArray(input) && input.length < iterations && input.every(sample));
  return (status === 'skipped' || status === 'unsupported') && samples === undefined;
}

function safeRunUrl(value: unknown) {
  if (value === null) return true;
  return strings(value) && /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/actions\/runs\/\d+$/.test(value);
}

export function parseReport(value: unknown): Report {
  if (!isObject(value) || value.schemaVersion !== 2) throw new Error('Unsupported benchmark report schema. Expected version 2.');
  const { id, generatedAt, methodology, version, versions, settings, environment, results } = value;
  if (!strings(id) || !runIdPattern.test(id) || !timestamp(generatedAt) || !integer(methodology) ||
      !profile(value.profile) || !strings(version) || !versionPattern.test(version) || !isObject(versions) ||
      versions['tracernest-logger'] !== version || !Object.values(versions).every(strings) ||
      !optional(value.durationMs, item => finite(item) && item >= 0) || !optional(value.npmInstallMs, finite) ||
      !optional(value.targeted, item => typeof item === 'boolean') ||
      !optional(value.sourceFingerprint, item => strings(item) && /^[0-9a-f]{64}$/.test(item))) {
    throw new Error('Invalid benchmark run metadata.');
  }
  if (!isObject(settings) || !integer(settings.iterations) || settings.iterations < 2 || !integer(settings.warmups) ||
      settings.gc !== true || !optional(settings.cooldownMs, integer) || !optional(settings.warmupOperationCap, integer) ||
      !optional(settings.order, item => item === 'catalog' || item === 'reverse')) throw new Error('Invalid benchmark sample configuration.');
  if (!isObject(environment) || !['node', 'v8', 'platform', 'release', 'arch', 'cpu'].every(key => strings(environment[key])) ||
      !['logicalCpus', 'availableCpus', 'memoryBytes'].every(key => integer(environment[key]) && Number(environment[key]) > 0) ||
      !['runner', 'runnerImage', 'commit', 'runId'].every(key => nullable(environment[key])) || !safeRunUrl(environment.runUrl) ||
      !optional(environment.runtimeFlags, item => Array.isArray(item) && item.every(flag => flag === '--expose-gc'))) {
    throw new Error('Invalid benchmark environment metadata.');
  }
  if (!optional(value.packageCompatibility, item => values(item, entry => isObject(entry) &&
      optional(entry.node, strings) && ['os', 'cpu'].every(key =>
        optional(entry[key], field => Array.isArray(field) && field.every(strings)))))) throw new Error('Invalid package compatibility metadata.');
  if (!Array.isArray(results) || !results.length || !results.every(row => validResult(row, settings.iterations as number))) {
    throw new Error('Invalid benchmark workload measurements or baselines.');
  }
  const ids = new Set(results.map(row => row.id));
  if (ids.size !== results.length || (!value.targeted && results.some(row => row.baseline && (row.baseline === row.id || !ids.has(row.baseline)))))
    throw new Error('Invalid benchmark workload measurements or baselines.');
  return value as unknown as Report;
}

export function parseHistory(value: unknown): RunReference[] {
  if (!Array.isArray(value) || !value.every(row => isObject(row) && strings(row.id) && runIdPattern.test(row.id) &&
      row.path === 'runs/' + row.id + '.json' && timestamp(row.generatedAt) && profile(row.profile) &&
      strings(row.version) && versionPattern.test(row.version)) ||
      new Set(value.map(row => row.id)).size !== value.length) throw new Error('Invalid benchmark run index.');
  return value as RunReference[];
}

export function parseRegression(value: unknown): RegressionArtifact {
  if (!isObject(value) || !strings(value.runId) || !runIdPattern.test(value.runId) ||
      !nullable(value.reason) || !(value.baselineRun === null || strings(value.baselineRun) && runIdPattern.test(value.baselineRun)) ||
      !Array.isArray(value.results) || !value.results.every(row => isObject(row) && strings(row.id) && strings(row.baseline) &&
        finite(row.throughputChangePercent) && finite(row.throughputDegradationPercent) &&
        optional(row.additionalLatencyMs, finite) && values(row.changes, finite))) {
    throw new Error('Invalid benchmark regression artifact.');
  }
  return value as unknown as RegressionArtifact;
}

