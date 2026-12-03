import type { Result } from '../benchmark/model.mts';
import { direction } from './analysis.mts';

// Declared presentation policy. The comparison is descriptive, not inferential.
export const tolerancePercent = 2;
const jsonSinks = new Set(['pino', 'bunyan', 'winston', 'log4js', 'roarr', 'bole', 'tslog']);

function cohort(row: Result) {
  if (row.category === 'footprint' && row.workload === 'installed-package') return 'installed package';
  if (row.category === 'comparison' && ['structured', 'plain'].includes(row.workload) && jsonSinks.has(row.target ?? '')) return 'JSON counting sink';
}

type Verdict = {
  metric: string; preference: ReturnType<typeof direction>; scenario: string; baseline: string;
  state: 'failed' | 'unavailable' | 'different' | 'comparable' | 'leads' | 'trails';
  delta?: number; percent?: number; winner?: string;
};
export function verdict(row: Result, baseline: Result, metric: string): Verdict {
  const preference = direction(metric);
  const measured = row.metrics?.[metric]?.median;
  const reference = baseline.metrics?.[metric]?.median;
  const details = { metric, preference, scenario: row.workload, baseline: baseline.id };
  if (row.status === 'failed' || baseline.status === 'failed') return { ...details, state: 'failed' } as const;
  if (row.status !== 'passed' || baseline.status !== 'passed' || !preference ||
      measured === undefined || reference === undefined || !Number.isFinite(measured) || !Number.isFinite(reference))
    return { ...details, state: 'unavailable' } as const;
  const parameters = (entry: Result) => JSON.stringify(Object.entries(entry.parameters ?? {}).sort(([a], [b]) => a.localeCompare(b)));
  if (!cohort(row) || cohort(row) !== cohort(baseline) || row.workload !== baseline.workload ||
      row.operations !== baseline.operations || parameters(row) !== parameters(baseline))
    return { ...details, state: 'different' } as const;
  const delta = measured - reference;
  const percent = reference === 0 ? undefined : delta / Math.abs(reference) * 100;
  const comparable = delta === 0 || (percent !== undefined && Math.abs(percent) <= tolerancePercent);
  const state = comparable ? 'comparable' : (delta > 0) === (preference === 'higher') ? 'leads' : 'trails';
  return { ...details, state, delta, percent, winner: comparable ? undefined : state === 'leads' ? row.target : baseline.target } as const;
}

export const jsonLogger = (row: Result) => cohort(row) === 'JSON counting sink';
