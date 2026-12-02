import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { catalog } from './catalog.mts';
import type { Sample } from './model.mts';

const worker = fileURLToPath(new URL('./worker.mts', import.meta.url));
const suite = catalog('full');
const cases = [
  ['http/fastify-mixed-1/tracernest-logger', 20, 'latencyP99Ms'],
  ['encryption/http-encrypted/tracernest-logger', 20, 'latencyMeanMs'],
  ['encryption/decrypt-4-workers-10240/tracernest-logger', 16, 'processedBytes'],
  ['redaction/http-synthetic-fields/tracernest-logger', 20, 'latencyMeanMs'],
  ['redaction/terminal-enabled-65536/tracernest-logger', 10, 'operations'],
  ['dashboard/stream-1000/tracernest-logger', 10, 'latencyMeanMs'],
  ['dashboard/login-1000/tracernest-logger', 6, 'latencyMeanMs'],
  ['dashboard/encrypted-listing-1000/tracernest-logger', 6, 'latencyMeanMs'],
  ['comparison/structured/errsole', 30, 'operations'],
  ['storage/sqlite-cleanup/tracernest-logger', 250, 'databaseBytesAfter'],
  ['faults/circular/tracernest-logger', 1, 'operations'],
  ['faults/invalid/tracernest-logger', 1, 'operations'],
  ['faults/closed-storage/tracernest-logger', 1, 'operations'],
  ['faults/shutdown-under-load/tracernest-logger', 1, 'operations'],
] as const;

test('verified package APIs complete representative real workloads', { timeout: 60000 }, () => {
  for (const [id, count, metric] of cases) {
    const spec = suite.find(row => row.id === id);
    assert(spec, id);
    const script = `
      const { fork } = require('node:child_process');
      const worker = fork(process.argv[1], ['sample', process.argv[2], process.argv[3], '1'], {
        stdio: ['ignore', 'ignore', 'inherit', 'ipc'], execArgv: ['--expose-gc'], timeout: 8000,
      });
      worker.on('message', value => console.log(JSON.stringify(value)));
      worker.on('exit', code => { process.exitCode = code ?? 1; });
    `;
    const result = spawnSync(process.execPath, ['-e', script, worker, JSON.stringify(spec), String(count)], {
      encoding: 'utf8', timeout: 10000,
    });
    assert.equal(result.status, 0, id + '\n' + result.stderr);
    const { sample } = JSON.parse(result.stdout) as { sample: Sample };
    assert(Number.isFinite(sample[metric]), id + ' missing ' + metric);
  }
});

