import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareToBaseline, rank, tracer, value } from '../src/analysis.mts';
import type { Result } from './model.mts';

const dist = (median: number) => ({ median, min: median, max: median, standardDeviation: 0 });
const measured = (id: string, rate: number, elapsed: number): Result => ({
  id, workload: 'structured', category: 'comparison', operations: 10, status: 'passed', target: id,
  metrics: { operationsPerSecond: dist(rate), elapsedMs: dist(elapsed) },
});

test('ranks only measured rows and honors the direction of the metric', () => {
  const rows = [measured(tracer, 100, 50), measured('test-adapter', 200, 25)];
  const unavailable: Result = { id: 'unavailable', workload: 'unavailable', category: 'logging', operations: 0, status: 'unsupported' };
  const rates = rank([...rows, unavailable], 'operationsPerSecond');
  assert(rates.length > 0);
  assert(!rates.includes(unavailable));
  assert(rates.some(row => row.target === tracer));
  assert(rates[0].metrics!.operationsPerSecond.median >= rates.at(-1)!.metrics!.operationsPerSecond.median);
  const elapsed = rank(rows, 'elapsedMs');
  assert(elapsed[0].metrics!.elapsedMs.median <= elapsed.at(-1)!.metrics!.elapsedMs.median);
});

test('computes signed changes only against the declared measured baseline', () => {
  const a = { id: 'base', workload: 'fixture', category: 'http', operations: 1, status: 'passed' } as const;
  const dist = (median: number) => ({ median, min: median, max: median, standardDeviation: 0 });
  const baseline = { ...a, metrics: { latencyP95Ms: dist(10), operationsPerSecond: dist(100), unexpectedErrorRate: dist(0) } };
  const row = { ...baseline, id: 'monitored', baseline: a.id,
    metrics: { latencyP95Ms: dist(8), operationsPerSecond: dist(80), unexpectedErrorRate: dist(.01) } };
  assert.deepEqual(compareToBaseline(row, baseline, 'latencyP95Ms'), { delta: -2, relative: -20, outcome: 'Favorable' });
  assert.deepEqual(compareToBaseline(row, baseline, 'operationsPerSecond'), { delta: -20, relative: -20, outcome: 'Trade-off' });
  assert.equal(compareToBaseline(row, baseline, 'unexpectedErrorRate')?.relative, undefined);
  assert.equal(compareToBaseline(row, { ...baseline, id: 'another' }, 'latencyP95Ms'), undefined);
  assert.equal(compareToBaseline(row, { ...baseline, status: 'skipped' }, 'latencyP95Ms'), undefined);
  assert.equal(value('unexpectedErrorRate', .0125), '1.25%');
  assert.equal(value('postGcHeapBytes', 1500000), '1.5 MB');
});

