export function metricUnit(metric: string): string {
  if (metric.includes('Bytes')) return 'B';
  if (metric.endsWith('Ms')) return 'ms';
  if (metric.endsWith('NsPerRecord')) return 'ns/record';
  if (/OpsPerSecond$|^operationsPerSecond$|WindowOps$/.test(metric)) return 'ops/s';
  if (metric.includes('Percent')) return '%';
  if (metric.endsWith('Rate') || metric.endsWith('Utilization') || metric === 'sloExceeded') return 'fraction';
  return 'count';
}

