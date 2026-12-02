import type { Case, Profile } from './model.mts';

export const competitors = ['console', 'pino', 'winston', 'bunyan', 'log4js', 'errsole', 'roarr', 'bole', 'tslog', 'loglevel', 'signale'];
const tracer = 'tracernest-logger';
export const categories = {
  logging: 'Logging throughput', http: 'HTTP monitoring overhead', memory: 'Memory efficiency',
  cpu: 'CPU utilization', eventLoop: 'Event loop and latency', retention: 'Log retention',
  encryption: 'Encryption', redaction: 'Redaction', storage: 'Storage adapters',
  dashboard: 'Dashboard performance', startup: 'Startup and shutdown', load: 'Load testing',
  stress: 'Stress testing', endurance: 'Endurance', faults: 'Fault tolerance',
  security: 'Security performance', comparison: 'Competitor comparisons', footprint: 'Package footprint',
};

export function catalog(profile: Profile): Case[] {
  const cases: Case[] = [];
  const add = (category: keyof typeof categories, workload: string, operations: number,
    parameters?: Case['parameters'], target = tracer, baseline?: string, unavailable?: Case['unavailable']) => {
    cases.push({ id: [category, workload, target].join('/'), category, workload, operations, parameters, target, baseline, unavailable });
  };
  const full = profile === 'full' || profile === 'publication';
  const standard = full || profile === 'standard' || profile === 'regression';
  const missing = (reason: string) => ({ status: 'unsupported' as const, reason });
  if (standard || profile === 'quick') {
    for (const volume of full ? [1000, 10000, 100000, 1000000] : standard ? [1000, 10000, 100000] : [1000]) {
      const shapes = ['plain', 'structured'];
      if (full && volume === 1000) shapes.push('nested', 'error', 'levels', 'large', 'bulk-loop', 'concurrent-producers');
      if (full && volume === 10000) shapes.push('error', 'levels', 'large', 'concurrent-producers');
      if (full && volume === 100000) shapes.push('bulk-loop', 'concurrent-producers');
      for (const shape of shapes) {
        add('logging', shape + '-' + volume, volume, { shape, cap: shape === 'large' ? 1000 : 5000 });
      }
    }
    add('memory', 'idle-baseline', 1, { durationMs: 150 }, 'application');
    add('memory', 'idle-initialized', 1, { durationMs: 150 }, tracer, 'memory/idle-baseline/application');
    add('startup', 'application', 1, {}, 'application');
    add('startup', 'tracernest-initialize-stop', 1, {}, tracer, 'startup/application/application');
    add('startup', 'sqlite-initialize', 1, { mode: 'storage' });
    add('footprint', 'installed-package', 1);
    if (full) add('logging', 'native-batch', 0, {}, tracer, undefined, missing('The public log API accepts one record per call.'));
  }
  if (standard || profile === 'quick' || profile === 'stress') {
    const levels = full || profile === 'stress' ? [1, 10, 50, 100, 250, 500, 1000] : standard ? [1, 10, 50, 100] : [1];
    for (const framework of full ? ['express', 'fastify'] : ['express']) {
      for (const concurrency of levels) {
        const category = profile === 'stress' ? 'stress' : 'http';
        const variants = full && concurrency === 10 ? ['mixed', 'large', 'request-only', 'response-only', 'headers'] : ['mixed'];
        for (const variant of variants) {
          const name = [framework, variant, concurrency].join('-');
          const parameters = { framework, concurrency, variant, bytes: variant === 'large' || profile === 'stress' ? 32768 : 256 };
          const count = Math.max(standard ? 300 : 100, concurrency * 2);
          add(category, name, count, parameters, 'application');
          add(category, name, count, parameters, tracer, [category, name, 'application'].join('/'));
        }
      }
    }
    if (full) {
      const parameters = { framework: 'express', concurrency: 10, bytes: 10240, variant: 'mixed' };
      add('encryption', 'http-unencrypted', 300, parameters);
      add('encryption', 'http-encrypted', 300, { ...parameters, encrypted: true }, tracer, 'encryption/http-unencrypted/tracernest-logger');
      add('redaction', 'http-synthetic-fields', 300, { ...parameters, verifyRedaction: true });
      add('redaction', 'http-redaction-disabled', 0, {}, tracer, undefined, missing('HTTP sanitization has no public disable switch in this release.'));
      for (const bytes of [256, 65536]) {
        add('redaction', 'terminal-disabled-' + bytes, 1000, { enabled: false, bytes });
        add('redaction', 'terminal-enabled-' + bytes, 1000, { enabled: true, bytes }, tracer,
          'redaction/terminal-disabled-' + bytes + '/tracernest-logger');
      }
    }
  }
  if (standard) {
    for (const cap of full ? [1000, 5000, 10000, 50000, 100000] : [5000]) {
      add('retention', 'fifo-' + cap, cap * 10, { cap });
    }
    for (const multiple of [1, 5]) {
      add('retention', 'fifo-5000-at-' + multiple + 'x', 5000 * multiple, { cap: 5000 });
    }
    add('cpu', 'idle', 1, { durationMs: 250 });
    add('eventLoop', 'sustained-logging', 1, { durationMs: full ? 5000 : 1000, cap: 5000 });
  }
  if (full || profile === 'endurance') {
    for (const minutes of profile === 'endurance' ? [1, 5, 15, 30, 60] : [1]) {
      add('endurance', minutes + 'm', 1, { durationMs: minutes * 60000, cap: 5000, targetLogsPerSecond: 2000 });
    }
  }
  if (full || profile === 'stress') {
    const parameters = { framework: 'express', concurrency: 100, bytes: 1024, variant: 'mixed', rate: 200 };
    for (const rate of [200, 600, 1200, 2400]) add('load', 'constant-' + rate + '-rps', rate * 2, { ...parameters, rate });
    add('load', 'ramp-200-to-800-rps', 2000, { ...parameters, ramp: true });
    add('stress', 'loopback-bursts', 2000, { ...parameters, rate: 0, burst: true });
    add('stress', 'large-log-payload-pressure', 100000, { shape: 'large', cap: 5000 });
  }
  if (full) {
    for (const bytes of [128, 1024, 10240, 102400, 1048576]) {
      const count = Math.min(5000, Math.ceil(16 * 1024 * 1024 / bytes));
      for (const operation of ['encrypt', 'decrypt']) {
        add('encryption', operation + '-' + bytes, count, { operation, bytes, concurrency: 1 });
        if (bytes === 10240 || bytes === 1048576) {
          add('encryption', operation + '-4-workers-' + bytes, count, { operation, bytes, concurrency: 4 });
        }
      }
    }
    for (const size of [1000, 5000, 50000]) {
      const modes = size === 1000
        ? ['html', 'health', 'session', 'login', 'listing', 'search', 'filter', 'pagination', 'sorting', 'active', 'stream', 'encrypted-listing']
        : ['listing', 'search', 'active'];
      for (const mode of modes) {
        add('dashboard', mode + '-' + size, mode === 'login' ? 24 : 120, { mode, size, concurrency: mode === 'active' ? 20 : 4 });
      }
    }
    for (const feature of ['session', 'rbac', 'rate-limit', 'sanitize', 'payload-validation']) {
      add('security', feature, 1000, { feature });
    }
    for (const mode of ['circular', 'invalid', 'closed-storage', 'restart', 'tampered-encryption', 'shutdown-under-load']) {
      add('faults', mode, 1, { mode });
    }
  }
  if (full || profile === 'storage') {
    for (const mode of ['insert', 'bulk-loop', 'concurrent-callers', 'retrieve', 'filter', 'pagination', 'date-range', 'cleanup', 'restart']) {
      add('storage', 'sqlite-' + mode, mode === 'restart' ? 1 : 250, { mode, adapter: 'sqlite' });
    }
    for (const adapter of ['mysql', 'postgres', 'timescale']) {
      for (const mode of ['replication', 'concurrent-replication', 'slow-pool', 'initialization', 'restart', 'retrieve', 'filter', 'pagination', 'date-range', 'cleanup', 'pool-outage']) {
        add('storage', adapter + '-' + mode, ['initialization', 'restart', 'pool-outage'].includes(mode) ? 1 : 250, { mode, adapter },
          tracer, undefined, process.env.BENCH_DATABASES === '1' ? undefined :
            { status: 'skipped', reason: 'Temporary database services were not enabled.' });
      }
    }
    add('storage', 'native-batch', 0, {}, tracer, undefined, missing('SqlStore has no public transactional batch API.'));
  }
  if (full || profile === 'comparison') {
    for (const target of [tracer, ...competitors]) {
      for (const shape of ['plain', 'structured']) {
        add('comparison', shape, 10000, { shape, cap: 10001 }, target);
      }
      if (target !== 'console' && target !== tracer && target !== 'errsole') {
        for (const capability of ['http-monitoring', 'dashboard', 'encryption', 'bounded-retention']) {
          add('comparison', capability, 0, {}, target, undefined, missing('No equivalent capability in the configured basic logging adapter.'));
        }
      }
      if (target !== 'console' && target !== tracer) add('footprint', 'installed-package', 1, {}, target);
    }
  }
  return cases;
}

