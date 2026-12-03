import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import type { Result } from './model.mts';
import { parseReport } from './schema.mts';
import { verdict } from '../src/verdict.mts';

const metric = 'coldImportMs';
function row(target: string, median: number): Result {
  return { id: target, target, category: 'footprint', workload: 'installed-package', operations: 1,
    status: 'passed', metrics: { [metric]: { median, min: median, max: median, standardDeviation: 0 } } };
}
test('verdict uses recorded medians, preference, inclusive practical tolerance and explicit baseline', () => {
  const a = row('tracernest-logger', 75), b = row('pino', 100);
  assert.equal(verdict(a,b,metric).winner, a.target);
  assert.equal(verdict(a,b,metric).percent,-25);
  assert.equal(verdict(b,a,metric).winner, a.target);
  assert.equal(verdict(row('pino',98),b,metric).state,'comparable');
  assert.equal(verdict(row('pino',101),a,metric).state,'trails');
  assert.equal(verdict(a,row('pino',0),metric).percent,undefined);
  assert.equal(verdict({...a,status:'failed'},b,metric).state,'failed');
  assert.equal(verdict({...a,status:'unsupported'},b,metric).state,'unavailable');
  assert.equal(verdict(a,b,'absent').state,'unavailable');
  assert.equal(verdict({...a,operations:2},b,metric).state,'different');
  assert.equal(verdict({...a,parameters:{cap:10}},b,metric).state,'different');
});
test('archived retaining and discard paths never get a head-to-head winner', () => {
  const report = parseReport(JSON.parse(readFileSync('public/benchmarks/latest.json','utf8')));
  const rows = report.results.filter(row => row.workload === 'structured' && row.category === 'comparison');
  if (!rows.length) return;
  for (const row of rows.filter(row => row.target !== 'tracernest-logger')) {
    const own = rows.find(row => row.target === 'tracernest-logger');
    if (own && own.status === 'passed' && row.status === 'passed') assert.equal(verdict(own,row,'operationsPerSecond').state,'different');
  }
});
