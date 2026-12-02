import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Case } from './model.mts';
import { measure } from './measure.mts';

const action = process.argv[2];
if (action === 'cold') {
  const started = performance.now();
  if (process.argv[3] !== 'application') await import(process.argv[3]);
  process.send?.({ importMs: performance.now() - started }, () => process.exit(0));
} else {
  const spec = JSON.parse(process.argv[3]) as Case;
  const count = Number(process.argv[4]);
  const warmups = Number(process.argv[5]);
  const dir = await mkdtemp(join(tmpdir(), 'tracernest-bench-'));
  try {
    const { makeWorkload } = await import('./workloads.mts');
    for (let n = 0; n < warmups; n++) {
      const warmDir = join(dir, 'warmup-' + n);
      const warm = await makeWorkload(spec, warmDir, Math.min(count, 1000), true);
      try { await warm.run(); await warm.verify?.(); } finally { await warm.close?.(); }
    }
    const workload = await makeWorkload(spec, join(dir, 'measured'), count, false);
    let sample;
    try { sample = await measure(workload); } finally { await workload.close?.(); }
    await rm(dir, { recursive: true, force: true, maxRetries: 5 });
    process.send?.({ sample });
  } catch (error) {
    // Only a fixed diagnostic and error type are sent to the public report.
    const kind = error instanceof RangeError ? 'RangeError' :
      error instanceof Error && error.name === 'AssertionError' ? 'AssertionError' : 'Error';
    if (process.env.BENCH_DEBUG === '1' && !process.env.GITHUB_ACTIONS) console.error(error);
    process.send?.({ error: 'Workload setup, execution, verification or cleanup failed (' + kind + ').' });
    process.exitCode = 1;
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 5 });
    process.disconnect?.();
  }
}

