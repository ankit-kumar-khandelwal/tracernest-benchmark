import type { Result, Status } from '../benchmark/model.mts';
import { metricUnit } from '../benchmark/units.mts';

export const tracer = 'tracernest-logger';
export const number = new Intl.NumberFormat('en', { maximumFractionDigits: 2 });
export const short = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
export const date = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });
export const statusLabels: Record<Status, string> = { passed: 'Measured', failed: 'Failed', skipped: 'Skipped', unsupported: 'N/A' };

export const humanize = (key: string) => key.replace(/([a-z])([A-Z])/g, '$1 $2').replaceAll('-', ' ').replace(/^./, char => char.toUpperCase());
const names: Record<string, string> = {
  [tracer]: 'TracerNest', application: 'Application baseline', console: 'Node.js console', pino: 'Pino', winston: 'Winston',
  bunyan: 'Bunyan', log4js: 'Log4js', errsole: 'Errsole', roarr: 'Roarr', bole: 'Bole', tslog: 'tslog',
  loglevel: 'loglevel', signale: 'Signale',
};
export const targetName = (target?: string) => target ? names[target] ?? target : '—';
export const sinkName = (target?: string) => target === tracer ? 'In-memory ring buffer'
  : target === 'errsole' ? 'Async counting sink'
  : ['console', 'loglevel', 'signale'].includes(target ?? '') ? 'Text stream or console' : 'Formatted output sink';

const labels: Record<string, string> = {
  operationsPerSecond: 'Throughput', elapsedMs: 'Elapsed time', latencyMeanMs: 'Mean latency',
  latencyP50Ms: 'P50 latency', latencyP90Ms: 'P90 latency', latencyP95Ms: 'P95 latency', latencyP99Ms: 'P99 latency', latencyP999Ms: 'P99.9 latency',
  latencyMaxMs: 'Max latency', unexpectedErrorRate: 'Unexpected errors', httpFailureRate: 'HTTP failure responses',
  postGcHeapBytes: 'Post-GC heap', postGcRssBytes: 'Post-GC RSS', observedPeakHeapBytes: 'Observed peak heap',
  startHeapBytes: 'Starting heap', normalizedCpuPercent: 'Normalized CPU', userCpuMs: 'User CPU',
  systemCpuMs: 'System CPU', retainedCount: 'Retained records', readyMs: 'Time to listen',
  directDependencies: 'Direct dependencies', resolvedProductionDependencies: 'Resolved production dependencies', coldImportMs: 'Cold import', initMs: 'Initialization', storeInitMs: 'Storage initialization', shutdownMs: 'Shutdown',
  sloExceeded: 'Threshold check', steadyOpsPerSecond: 'Throughput at capacity',
  minimumWindowOps: 'Minimum window throughput', maximumWindowOps: 'Maximum window throughput',
};
export const metricLabel = (metric: string) => labels[metric] ?? humanize(metric);

export function direction(metric: string): 'higher' | 'lower' | undefined {
  if (['operationsPerSecond', 'steadyOpsPerSecond', 'fillOpsPerSecond', 'minimumWindowOps', 'maximumWindowOps'].includes(metric)) return 'higher';
  if (/^(latency|eventLoop.*Ms|observedPeak|postGc|startHeap|coldImport|ready|initMs|shutdown|elapsed|storeInit|userCpu|systemCpu|normalizedCpu|unexpectedErrorRate|directDependencies|resolvedProductionDependencies|compressedBytes|unpackedBytes|maxTimerDriftMs)/.test(metric)) return 'lower';
}

export function value(metric: string, amount: number | undefined, shortRate = false): string {
  if (amount === undefined || !Number.isFinite(amount)) return '—';
  const unit = metricUnit(metric);
  if (unit === 'B') return Math.abs(amount) >= 1e6 ? number.format(amount / 1e6) + ' MB'
    : Math.abs(amount) >= 1e3 ? number.format(amount / 1e3) + ' kB' : number.format(amount) + ' B';
  if (unit === 'ms') return (amount !== 0 && Math.abs(amount) < .01 ? amount.toPrecision(2) : number.format(amount)) + ' ms';
  if (unit === 'fraction') return number.format(amount * 100) + '%';
  if (unit === '%') return number.format(amount) + '%';
  if (unit === 'ops/s') return (shortRate ? short : number).format(amount) + ' ops/s';
  if (unit === 'ns/record') return number.format(amount) + ' ns/record';
  return number.format(amount);
}

export function rank(rows: Result[], metric: string) {
  const order = direction(metric) === 'lower' ? 1 : -1;
  return rows.filter(row => row.status === 'passed' && Number.isFinite(row.metrics?.[metric]?.median))
    .sort((a, b) => order * (a.metrics![metric].median - b.metrics![metric].median));
}

export function compareToBaseline(row: Result, baseline: Result, metric: string) {
  if (row.status !== 'passed' || baseline.status !== 'passed' || row.baseline !== baseline.id) return;
  const measured = row.metrics?.[metric]?.median;
  const reference = baseline.metrics?.[metric]?.median;
  if (measured === undefined || reference === undefined) return;
  const delta = measured - reference;
  const preference = direction(metric);
  return { delta, relative: reference === 0 ? undefined : delta / reference * 100,
    outcome: delta === 0 ? 'Even' : !preference ? 'Changed'
      : ((delta > 0) === (preference === 'higher')) ? 'Favorable' : 'Trade-off' };
}

