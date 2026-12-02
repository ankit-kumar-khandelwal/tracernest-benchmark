import { EventEmitter, once } from 'node:events';
import { createServer, get } from 'node:http';
import type { AddressInfo } from 'node:net';
import assert from 'node:assert/strict';
import { Console } from 'node:console';
import { createRequire } from 'node:module';
import { readFileSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { Writable } from 'node:stream';
import { Worker } from 'node:worker_threads';
import { setImmediate as yieldLoop, setTimeout as delay } from 'node:timers/promises';
import type { LogLevel } from 'tracernest-logger';
import type { Case } from './model.mts';
import type { Workload } from './measure.mts';

const require = createRequire(import.meta.url);
const message = 'Request completed';
const levels: LogLevel[] = ['debug', 'info', 'warn', 'error'];
const errorStack = 'Error: synthetic failure\n    at benchmark (synthetic.mjs:1:1)';
const batchSize = 250;

type LegacyAdapter = (sink: Writable, dir: string, cap: number) => {
  log: (message: string, fields?: Record<string, unknown>) => void;
  close?: () => void | Promise<void>;
};
async function logging(spec: Case, dir: string, count: number): Promise<Workload> {
  const shape = String(spec.parameters?.shape);
  const cap = Number(spec.parameters?.cap);
  const target = spec.target!;
  const tracer = target === 'tracernest-logger' ? (await import('./tracer.mts')).createTracer(dir, cap) : undefined;
  let writes = 0;
  const sink = new Writable({ write(_chunk, _encoding, done) { writes++; done(); } });
  const original = process.stdout.write;
  const originalError = process.stderr.write;
  const large = 'x'.repeat(8192);
  let cleanup: (() => void | Promise<void>) | undefined;
  const log = tracer ? tracer.log.bind(tracer) : (() => {
    if (target === 'console') {
      const console = new Console(sink);
      return (_level: LogLevel, text: string, fields?: Record<string, unknown>) => fields ? console.log(text, fields) : console.log(text);
    }
    if (target === 'errsole') {
      const errsole = require('errsole') as typeof import('errsole');
      const ready = new EventEmitter();
      errsole.initialize({ storage: { once: ready.once.bind(ready),
        postLogs: (records: Array<{ source: string; message: string }>) => {
          for (const record of records) if (record.source === 'errsole' && record.message === message) writes++;
        },
      },
        enableConsoleOutput: false, exitOnException: false, enableDashboard: false, collectLogs: [] });
      ready.emit('ready');
      return (_level: LogLevel, text: string, fields?: Record<string, unknown>) => fields ? errsole.meta(fields).info(text) : errsole.info(text);
    }
    if (target === 'loglevel') process.stdout.write = sink.write.bind(sink);
    const adapters = require('./adapters.cjs') as Record<string, LegacyAdapter>;
    const adapter = adapters[target](sink, dir, cap);
    cleanup = adapter.close;
    return (_level: LogLevel, text: string, fields?: Record<string, unknown>) => adapter.log(text, fields);
  })();
  function close() {
    process.stdout.write = original;
    process.stderr.write = originalError;
    tracer?.stop();
    return cleanup?.();
  }
  function write(i: number) {
    const metadata = shape === 'plain' || shape === 'bulk-loop' || shape === 'levels' ? undefined
      : shape === 'error' ? { error: { name: 'Error', message: 'synthetic failure', stack: errorStack } }
      : shape === 'large' ? { index: i, payload: large + i }
      : shape === 'nested' ? { request: { id: i, nested: { response: [{ status: 200, bytes: 512 }] } } }
      : { requestId: i, durationMs: 42, response: { status: 200, bytes: 512 } };
    log(shape === 'levels' ? levels[i % levels.length] : shape === 'error' ? 'error' : 'info', message, metadata);
  }
  return {
    run() {
      if (shape === 'concurrent-producers') return (async () => {
        let next = 0;
        await Promise.all(Array.from({ length: 4 }, async () => {
          while (next < count) {
            const start = next;
            next += batchSize;
            for (let i = start; i < Math.min(next, count); i++) write(i);
            await yieldLoop();
          }
        }));
        return { operations: count };
      })();
      for (let start = 0; start < count; start += batchSize) {
        for (let i = start; i < Math.min(start + batchSize, count); i++) write(i);
      }
      if (target === 'errsole') return (async () => {
        const deadline = performance.now() + 10000;
        while (writes < count && performance.now() < deadline) await yieldLoop();
        return { operations: count };
      })();
      return { operations: count };
    },
    verify() { assert.equal(tracer?.ringBuffer.size() ?? writes, tracer ? Math.min(count, cap) : count); },
    collect() {
      const retained = tracer?.ringBuffer.size() ?? 0;
      return {
        recordsProcessed: count, recordsRetained: retained,
        recordsEvicted: tracer ? count - retained : 0,
        recordsPersisted: 0, recordsDiscarded: tracer ? 0 : writes,
      };
    },
    close,
  };

}

async function sustained(spec: Case, dir: string): Promise<Workload> {
  const { createTracer } = await import('./tracer.mts');
  const cap = Number(spec.parameters?.cap);
  const duration = Number(spec.parameters?.durationMs);
  const targetRate = Number(spec.parameters?.targetLogsPerSecond ?? 0);
  const paceMs = targetRate ? 50 : 0;
  const chunkSize = paceMs ? targetRate * paceMs / 1000 : batchSize;
  const tracer = createTracer(dir, cap);
  let total = 0;
  return {
    async run() {
      const start = performance.now();
      const deadline = start + duration;
      let windowStart = start;
      let windowOperations = 0;
      let maxTimerDriftMs = 0;
      let nextTick = start + 100;
      let minimumWindowOps = Infinity;
      let maximumWindowOps = 0;
      let minimumWindowCpuPercent = Infinity;
      let maximumWindowCpuPercent = 0;
      let windowCpu = process.cpuUsage();
      let windows = 0;
      const firstHeapBytes = process.memoryUsage().heapUsed;
      let minWindowHeapBytes = firstHeapBytes;
      let maxWindowHeapBytes = firstHeapBytes;
      let highestRssBytes = process.memoryUsage().rss;
      while (performance.now() < deadline) {
        const tick = performance.now();
        for (let i = 0; i < chunkSize && performance.now() < deadline; i++) {
          tracer.log('info', message, { sequence: total++ });
          windowOperations++;
        }
        if (paceMs) {
          const remaining = Math.min(tick + paceMs, deadline) - performance.now();
          if (remaining > 0) await delay(remaining);
          else await yieldLoop();
        } else await yieldLoop();
        const now = performance.now();
        if (now >= nextTick) {
          maxTimerDriftMs = Math.max(maxTimerDriftMs, now - nextTick);
          nextTick = now + 100;
        }
        if (now - windowStart >= 1000) {
          const rate = windowOperations * 1000 / (now - windowStart);
          const cpu = process.cpuUsage(windowCpu);
          const percent = (cpu.user + cpu.system) / ((now - windowStart) * 10);
          windowCpu = process.cpuUsage();
          minimumWindowCpuPercent = Math.min(minimumWindowCpuPercent, percent);
          maximumWindowCpuPercent = Math.max(maximumWindowCpuPercent, percent);
          minimumWindowOps = Math.min(minimumWindowOps, rate);
          maximumWindowOps = Math.max(maximumWindowOps, rate);
          const memory = process.memoryUsage();
          highestRssBytes = Math.max(highestRssBytes, memory.rss);
          minWindowHeapBytes = Math.min(minWindowHeapBytes, memory.heapUsed);
          maxWindowHeapBytes = Math.max(maxWindowHeapBytes, memory.heapUsed);
          windows++;
          windowOperations = 0;
          windowStart = now;
        }
      }
      return { operations: total, metrics: {
        firstHeapBytes, lastHeapBytes: process.memoryUsage().heapUsed, highestRssBytes, maxTimerDriftMs, windows,
        ...(windows ? { minimumWindowOps, maximumWindowOps, minWindowHeapBytes, maxWindowHeapBytes,
          minimumWindowCpuPercentOfOneCore: minimumWindowCpuPercent, maximumWindowCpuPercentOfOneCore: maximumWindowCpuPercent } : {}),
      } };
    },
    verify() { assert.equal(tracer.ringBuffer.size(), Math.min(total, cap)); },
    close() { tracer.stop(); },
  };
}

async function retention(spec: Case, dir: string, count: number): Promise<Workload> {
  const { createTracer } = await import('./tracer.mts');
  const cap = Number(spec.parameters?.cap);
  const tracer = createTracer(dir, cap);
  return {
    async run() {
      let fillMs = 0;
      let steadyMs = 0;
      let heapAtCapacityBytes = 0;
      let heapAtMidpointBytes = 0;
      for (let start = 0; start < count; start += cap) {
        const at = performance.now();
        for (let i = start; i < Math.min(start + cap, count); i++) tracer.log('info', message, { sequence: i });
        const elapsed = performance.now() - at;
        if (start === 0) {
          fillMs = elapsed;
          heapAtCapacityBytes = process.memoryUsage().heapUsed;
        } else steadyMs += elapsed;
        if (start === 4 * cap) heapAtMidpointBytes = process.memoryUsage().heapUsed;
        await yieldLoop();
      }
      const steadyOps = Math.max(0, count - cap);
      return { operations: count, metrics: { fillMs, steadyMs, fillOpsPerSecond: Math.min(count, cap) * 1000 / fillMs,
        heapAtCapacityBytes, heapAtMidpointBytes, heapAtLoadEndBytes: process.memoryUsage().heapUsed,
        retainedCount: tracer.ringBuffer.size(), ...(steadyOps ? {
          steadyOpsPerSecond: steadyOps * 1000 / steadyMs,
          steadyMinusFillNsPerRecord: (steadyMs / steadyOps - fillMs / cap) * 1e6,
        } : {}) } };
    },
    verify() {
      const records = tracer.ringBuffer.toArray();
      assert.equal(records.length, Math.min(count, cap));
      records.forEach((record, index) => assert.equal(record.metadata?.sequence, count - records.length + index));
    },
    close() { tracer.stop(); },
  };
}

async function cryptoWork(spec: Case, count: number): Promise<Workload> {
  const { key } = await import('./tracer.mts');
  const bytes = Number(spec.parameters?.bytes);
  const concurrency = Number(spec.parameters?.concurrency ?? 1);
  if (concurrency > 1) {
    const workers = Array.from({ length: concurrency }, (_, index) => new Worker(new URL('./crypto-thread.mts', import.meta.url), {
      execArgv: [], workerData: {
        count: Math.floor(count / concurrency) + Number(index < count % concurrency),
        bytes, operation: spec.parameters?.operation, key,
      },
    }));
    const close = async () => { await Promise.all(workers.map(worker => worker.terminate())); };
    try { await Promise.all(workers.map(worker => once(worker, 'message'))); }
    catch (error) { await close(); throw error; }
    const dispatch = async (command: 'run' | 'verify') => {
      await Promise.all(workers.map(worker => {
        const reply = once(worker, 'message');
        worker.postMessage(command);
        return reply;
      }));
    };
    return {
      async run() { await dispatch('run'); return { operations: count, metrics: { processedBytes: bytes * count } }; },
      async verify() { await dispatch('verify'); },
      close,
    };
  }
  const { FastCrypto } = await import('tracernest-logger');
  const plaintext = 'x'.repeat(bytes);
  const encrypted = FastCrypto.encrypt(plaintext, key);
  const encrypt = spec.parameters?.operation === 'encrypt';
  let output: string | ReturnType<typeof FastCrypto.encrypt> = '';
  return {
    run() {
      for (let i = 0; i < count; i++) output = encrypt ? FastCrypto.encrypt(plaintext, key) : FastCrypto.decrypt(encrypted, key);
      return { operations: count, metrics: { processedBytes: plaintext.length * count } };
    },
    verify() { assert.equal(typeof output === 'string' ? output : FastCrypto.decrypt(output, key), plaintext); },
  };
}

async function security(spec: Case, count: number): Promise<Workload> {
  const { CryptoSecurity, RateLimiter, RBACManager, Sanitizer } = await import('tracernest-logger');
  const { key } = await import('./tracer.mts');
  const token = CryptoSecurity.createToken({ sub: 'benchmark' }, key, 3600);
  const role = new RBACManager();
  const limiter = new RateLimiter({ maxAttempts: count + 1 });
  const data = '{"kind":"sample","values":[1,2,3]}';
  const operations: Record<string, () => boolean> = {
    session: () => CryptoSecurity.verifyToken<{ sub: string }>(token, key)?.sub === 'benchmark',
    rbac: () => role.hasPermission('admin', 'logs:read'),
    'rate-limit': () => limiter.consume('benchmark').allowed,
    sanitize: () => Sanitizer.escapeHtml('Sample <b> markup').includes('&lt;b&gt;'),
    'payload-validation': () => Array.isArray(JSON.parse(data).values),
  };
  const operation = operations[String(spec.parameters?.feature)];
  let correct = 0;
  return {
    run() {
      for (let i = 0; i < count; i++) correct += Number(operation());
      return { operations: count };
    },
    verify() { assert.equal(correct, count); },
    close() { limiter.destroy(); },
  };
}

async function terminalRedaction(spec: Case, count: number): Promise<Workload> {
  const { TerminalInterceptor } = await import('tracernest-logger');
  const { enabled, bytes } = spec.parameters!;
  const marker = 'synthetic-private-value-001';
  const payload = JSON.stringify({ level: 'info', users: [{ password: marker, secret: marker }],
    text: 'x'.repeat(Number(bytes)), public: 'visible' });
  const original = process.stdout.write;
  let received = 0;
  let output = '';
  // Bypass the physical terminal in both members of the pair.
  process.stdout.write = () => true;
  const interceptor = new TerminalInterceptor({ redactSensitive: enabled === true, callback(entry) {
    received++;
    output = entry.raw;
  } });
  interceptor.attach(true, false);
  return {
    run() {
      for (let i = 0; i < count; i++) process.stdout.write(payload);
      return { operations: count };
    },
    verify() {
      assert.equal(received, count);
      const parsed = JSON.parse(output);
      assert.equal(parsed.public, 'visible');
      for (const field of ['password', 'secret']) assert.equal(parsed.users[0][field], enabled ? '[REDACTED]' : marker);
    },
    close() {
      interceptor.restore();
      process.stdout.write = original;
    },
  };
}

async function fault(spec: Case, dir: string): Promise<Workload> {
  const { FastCrypto } = await import('tracernest-logger');
  const { createTracer, key } = await import('./tracer.mts');
  let tracer = createTracer(dir, 100, { persistLogs: true });
  const mode = spec.parameters?.mode;
  let outcome = false;
  const entry = { id: 'fault', timestamp: Date.now(), level: 'info' as const, source: 'api' as const, message, raw: message };
  return {
    async run() {
      if (mode === 'circular' || mode === 'invalid' || mode === 'closed-storage') {
        const metadata: Record<string, unknown> = {};
        if (mode === 'circular') metadata.self = metadata;
        if (mode === 'invalid') metadata.value = 1n;
        if (mode === 'closed-storage') tracer.sqlStore.close();
        tracer.ringBuffer.push({ ...entry, metadata });
        tracer.log('info', 'continued');
        const continued = tracer.ringBuffer.toArray().some(record => record.message === 'continued');
        outcome = continued && (mode === 'closed-storage'
          ? !tracer.sqlStore.checkHealth().connected : tracer.sqlStore.getLogsCount() === 1);
      } else if (mode === 'restart') {
        tracer.sqlStore.saveLog(entry);
        tracer.stop();
        tracer = createTracer(dir, 100, { persistLogs: true });
        outcome = tracer.ringBuffer.toArray().some(row => row.id === entry.id);
      } else if (mode === 'tampered-encryption') {
        const encrypted = FastCrypto.encrypt(message, key);
        try { FastCrypto.decrypt(encrypted, key + '-wrong'); } catch { outcome = true; }
      } else {
        tracer.stop();
        tracer = createTracer(dir, 100, { gracefulShutdown: { signals: [], exitProcess: false } });
        const app = createServer((_req, res) => {
          app.emit('benchmark-request-start');
          setTimeout(() => res.end('completed'), 50);
        });
        app.listen(0, '127.0.0.1');
        await once(app, 'listening');
        tracer.shutdownManager.setServer(app);
        const started = once(app, 'benchmark-request-start');
        const completed = new Promise<void>((resolve, reject) => {
          get({ host: '127.0.0.1', port: (app.address() as AddressInfo).port, agent: false }, res => {
            res.resume();
            res.once('end', resolve);
            res.once('error', reject);
          }).once('error', reject);
        });
        await Promise.race([started, completed]);
        for (let i = 0; i < 1000; i++) tracer.log('info', message);
        await Promise.all([tracer.gracefulShutdown('benchmark'), completed]);
        outcome = !app.listening && !tracer.sqlStore.checkHealth().connected;
      }
      return { operations: 1 };
    },
    verify() { assert(outcome, 'Expected fault-handling behavior was not observed'); },
    close() { tracer.stop(); },
  };
}

function footprint(target: string): Workload {
  const root = join(process.cwd(), 'node_modules', target);
  const meta = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
    dependencies?: Record<string, string>; engines?: { node?: string };
  };
  const seen = new Set<string>();
  const walk = (folder: string, dependencies: Record<string, string>) => {
    for (const dependency of Object.keys(dependencies)) {
      const paths = createRequire(join(folder, 'package.json')).resolve.paths(dependency) ?? [];
      const file = paths.map(path => join(path, dependency, 'package.json')).find(path => existsSync(path));
      if (!file || seen.has(file)) continue;
      seen.add(file);
      const data = JSON.parse(readFileSync(file, 'utf8')) as typeof meta;
      walk(join(file, '..'), data.dependencies ?? {});
    }
  };
  walk(root, meta.dependencies ?? {});
  const directDependencies = Object.keys(meta.dependencies ?? {}).length;
  return { run() {
    return { operations: 1, metrics: { directDependencies,
      resolvedProductionDependencies: seen.size, transitiveOnlyDependencies: seen.size - directDependencies,
      manifestBytes: statSync(join(root, 'package.json')).size } };
  } };
}

export async function makeWorkload(spec: Case, dir: string, count: number, warmup: boolean): Promise<Workload> {
  const p = spec.parameters ?? {};
  if (p.framework || spec.category === 'dashboard') return (await import('./http.mts')).httpWorkload(spec, dir, count);
  switch (spec.category === 'startup' && p.mode === 'storage' ? 'startup-storage' : spec.category) {
    case 'logging':
    case 'stress':
    case 'comparison': return logging(spec, dir, count);
    case 'eventLoop':
    case 'endurance': return sustained(warmup ? { ...spec, parameters: { ...p, durationMs: 250 } } : spec, dir);
    case 'retention': return retention(spec, dir, count);
    case 'encryption': return cryptoWork(spec, count);
    case 'redaction': return terminalRedaction(spec, count);
    case 'storage': return (await import('./storage.mts')).storageWorkload(spec, dir, count);
    case 'security': return security(spec, count);
    case 'faults': return fault(spec, dir);
    case 'footprint': return footprint(spec.target!);
    case 'startup': {
      const createTracer = spec.target === 'application' ? undefined : (await import('./tracer.mts')).createTracer;
      return {
        async run() {
          const start = performance.now();
          const tracer = createTracer?.(join(dir, 'tracer'), 5000, { gracefulShutdown: { signals: [], exitProcess: false } });
          const initMs = performance.now() - start;
          const app = createServer((_req, res) => res.end('ready'));
          app.listen(0, '127.0.0.1');
          await once(app, 'listening');
          const ready = performance.now();
          tracer?.shutdownManager.setServer(app);
          if (tracer) await tracer.gracefulShutdown('benchmark');
          else await new Promise<void>(resolve => app.close(() => resolve()));
          const shutdownMs = performance.now() - ready;
          assert(!app.listening && (!tracer || !tracer.sqlStore.checkHealth().connected));
          return { operations: 1, metrics: {
            ...(tracer ? { initMs } : {}), readyMs: ready - start, shutdownMs, startupAndShutdownMs: performance.now() - start,
          } };
        },
      };
    }
    case 'startup-storage': {
      const { SqlStore } = await import('tracernest-logger');
      return {
        run() {
          const start = performance.now();
          const store = new SqlStore({ dataDir: dir });
          const storeInitMs = performance.now() - start;
          store.close();
          return { operations: 1, metrics: { storeInitMs } };
        },
      };
    }
    case 'memory':
    case 'cpu': {
      const tracer = spec.target === 'application' ? undefined : (await import('./tracer.mts')).createTracer(dir);
      return {
        async run() { await delay(Number(p.durationMs)); return { operations: 1 }; },
        close() { tracer?.stop(); },
      };
    }
    default: throw new Error('Unknown workload category');
  }
}

