import type { Distribution } from './model.mts';

export function describe(values: number[]): Required<Omit<Distribution, 'coefficientOfVariation'>> & Pick<Distribution, 'coefficientOfVariation'> {
  if (!values.length || !values.every(Number.isFinite)) throw new Error('Statistics require finite observations.');
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const mean = sorted.reduce((sum, value) => sum + value, 0) / sorted.length;
  const variance = sorted.reduce((sum, value) => sum + (value - mean) ** 2, 0) / sorted.length;
  const standardDeviation = Math.sqrt(variance);
  return { min: sorted[0], max: sorted[sorted.length - 1], median: sorted.length % 2 ? sorted[middle] :
    (sorted[middle - 1] + sorted[middle]) / 2, standardDeviation, mean, variance,
    ...(mean > 0 && sorted[0] >= 0 ? { coefficientOfVariation: standardDeviation / mean } : {}) };
}

