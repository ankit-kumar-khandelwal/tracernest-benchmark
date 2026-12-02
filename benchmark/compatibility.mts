import type { Report, Result } from './model.mts';

function sorted(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sorted);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value)
    .filter(([, item]) => item !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, sorted(item)]));
  return value;
}

const equivalent = (a: unknown, b: unknown) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));

export function compatibilityReasons(current: Report, baseline: Report): string[] {
  const reasons = [];
  if (current.methodology !== baseline.methodology) reasons.push('Measurement revisions differ.');
  if (!current.sourceFingerprint || current.sourceFingerprint !== baseline.sourceFingerprint) reasons.push('Engine and dependency fingerprints are unavailable or differ.');
  if (current.profile !== baseline.profile) reasons.push('Benchmark profiles differ.');
  if (!equivalent(current.settings, baseline.settings)) reasons.push('Sample settings differ.');
  const runnerFields = ({ commit: _commit, runId: _id, runUrl: _url, ...environment }: Report['environment']) => environment;
  if (!equivalent(runnerFields(current.environment), runnerFields(baseline.environment))) reasons.push('Runner fingerprints differ.');
  const competitors = ({ 'tracernest-logger': _tracer, ...packages }: Report['versions']) => packages;
  if (!equivalent(competitors(current.versions), competitors(baseline.versions))) reasons.push('Comparator dependency versions differ.');
  if (current.targeted || baseline.targeted) reasons.push('A run contains only a selected subset of cases.');
  return reasons;
}

export function matchingWorkload(current: Result, baseline: Result) {
  return current.status === 'passed' && baseline.status === 'passed' && current.id === baseline.id &&
    current.operations === baseline.operations && equivalent(current.parameters, baseline.parameters);
}

