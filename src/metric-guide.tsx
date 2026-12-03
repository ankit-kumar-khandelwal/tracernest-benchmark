import { direction, metricLabel } from './analysis.mts';

const meanings: Record<string, string> = {
  operationsPerSecond: 'How many operations finish each second. In an HTTP test, one operation is a request.',
  elapsedMs: 'How long it took to complete the measured work.',
  latencyMeanMs: 'How long an operation takes on average.',
  latencyMaxMs: 'The longest observed response time.',
  postGcHeapBytes: 'JavaScript memory still in use after garbage collection.',
  postGcRssBytes: 'Total resident memory occupied by the process after garbage collection.',
  normalizedCpuPercent: 'The share of available processor capacity used during the test.',
  unexpectedErrorRate: 'The share of measured operations that failed unexpectedly.',
  coldImportMs: 'Time to load the package in a fresh process.',
  directDependencies: 'The number of runtime packages listed directly by the library.',
  retainedCount: 'Records that can still be read from the bounded buffer after the test.',
};
export function MetricGuide({metric}: {metric:string}) {
  const percentile = /^latencyP(50|90|95|99|999)Ms$/.exec(metric);
  const meaning = percentile ? 'The time within which ' + (percentile[1] === '999' ? '99.9' : percentile[1]) + '% of observed operations completed.' : meanings[metric];
  return <details className="metric-guide"><summary>What does this mean?</summary><p>{meaning ?? metricLabel(metric) + ' is reported for the selected workload.'} {direction(metric) && (direction(metric) === 'higher' ? 'Higher' : 'Lower') + ' values are preferred within matching configurations.'}</p></details>;
}
