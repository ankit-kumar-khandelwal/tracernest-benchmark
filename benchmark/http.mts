import assert from 'node:assert/strict';
import { Agent, request, type Server } from 'node:http';
import { once } from 'node:events';
import { performance } from 'node:perf_hooks';
import { setTimeout as delay } from 'node:timers/promises';
import type { AddressInfo } from 'node:net';
import type { Case } from './model.mts';
import type { Workload } from './measure.mts';

const secretMarker = 'synthetic-private-value-001';
const username = 'benchmark-admin';
const password = 'Synthetic-Password-for-Benchmark-123!';

export async function httpWorkload(spec: Case, dir: string, count: number): Promise<Workload> {
  const p = spec.parameters ?? {};
  const dashboard = spec.category === 'dashboard';
  const concurrency = Number(p.concurrency ?? 1);
  const bytes = Number(p.bytes ?? 256);
  const variant = p.variant ?? 'mixed';
  const payload = JSON.stringify({ text: 'x'.repeat(bytes), users: [{ password: secretMarker, token: secretMarker, public: 'visible' }] });
  const incoming = ['response-only', 'headers'].includes(String(variant)) ? undefined : payload;
  const outgoing = ['request-only', 'headers'].includes(String(variant)) ? undefined : payload;
  const methods = variant === 'mixed' || variant === 'large' ? ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] : ['POST'];
  const monitored = spec.target !== 'application';
  const tracerModule = monitored ? await import('./tracer.mts') : undefined;
  const tracer = tracerModule?.createTracer(dir, dashboard ? Number(p.size) + count : count + 1, {
    interceptHttp: !dashboard, encryptPayloads: p.encrypted === true, encryptionKey: tracerModule.key,
    maxHttpBodyBytes: bytes + 1024,
  });
  let server: Server;
  let closeServer: () => Promise<void>;
  const agent = new Agent({ keepAlive: true, maxSockets: concurrency, maxFreeSockets: concurrency });
  let session: string | undefined;
  let active: NodeJS.Timeout | undefined;
  try {
    if (dashboard) {
      assert(tracer && tracerModule);
      const { CryptoSecurity, FastCrypto } = await import('tracernest-logger');
      const hashed = CryptoSecurity.hashPassword(password);
      tracer.sqlStore.createUser({ id: username, username, passwordHash: hashed.hash, salt: hashed.salt,
        role: 'admin', tokenVersion: 1, createdAt: 1700000000000 });
      session = CryptoSecurity.createToken({ userId: username, username, role: 'admin', tokenVersion: 1 }, tracer.secret, 3600);
      for (let i = 0; i < Number(p.size); i++) tracer.log(i % 4 === 0 ? 'warn' : 'info', i % 3 === 0 ? 'sample match' : 'sample');
      if (p.mode === 'encrypted-listing') {
        const requestBody = { __encrypted: true, encrypted: true, ...FastCrypto.encrypt(payload, tracerModule.key) };
        for (let i = 0; i < 100; i++) tracer.log('info', 'encrypted sample', {
          http: { encrypted: true, requestBody },
        });
      }
      server = tracer.listen(0, '127.0.0.1');
      closeServer = async () => { await new Promise<void>(resolve => server.close(() => resolve())); };
      await once(server, 'listening');
    } else if (p.framework === 'fastify') {
      const { default: fastify } = await import('fastify');
      const app = fastify({ logger: false, bodyLimit: bytes + 1024 });
      if (tracer) {
        const middleware = tracer.httpLogger.middleware();
        app.addHook('onRequest', (req, reply, done) => middleware(req.raw, reply.raw, done));
      }
      app.route({ method: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'], url: '/:outcome',
        handler(req, reply) {
          reply.code(req.url === '/failure' ? 503 : 200);
          return outgoing === undefined ? reply.send() : reply.type('application/json').send(outgoing);
        } });
      await app.listen({ port: 0, host: '127.0.0.1' });
      server = app.server;
      closeServer = () => app.close();
    } else {
      const { default: express } = await import('express');
      const app = express();
      if (tracer) app.use(tracer.middleware());
      app.use(express.json({ limit: bytes + 1024 }));
      app.use((req, res) => {
        res.status(req.path === '/failure' ? 503 : 200);
        if (outgoing === undefined) res.end();
        else res.type('application/json').send(outgoing);
      });
      server = app.listen(0, '127.0.0.1');
      closeServer = async () => { await new Promise<void>(resolve => server.close(() => resolve())); };
      await once(server, 'listening');
    }
  } catch (error) {
    agent.destroy();
    tracer?.stop();
    throw error;
  }

  const dashboardPaths: Record<string, string> = {
    html: '', health: '/api/health', session: '/api/auth/me', listing: '/api/logs',
    search: '/api/logs?search=match', filter: '/api/logs?level=warn', pagination: '/api/logs?offset=50&limit=25',
    sorting: '/api/logs?sortBy=level&order=asc', active: '/api/logs', login: '/api/auth/login',
    stream: '/api/logs/stream', 'encrypted-listing': '/api/logs?decrypt=true',
  };
  const port = (server.address() as AddressInfo).port;
  let rejected = 0;
  let failedResponses = 0;
  let scheduled = 0;
  const latencies: number[] = [];
  const send = (index: number): Promise<{ latency: number; unexpected: boolean; failedResponse: boolean }> => {
    const method = dashboard ? p.mode === 'login' ? 'POST' : 'GET' : methods[index % methods.length];
    const deliberateFailure = !dashboard && index % 17 === 16;
    const body = p.mode === 'login' ? JSON.stringify({ username, password }) : method === 'GET' ? undefined : incoming;
    const start = performance.now();
    return new Promise(resolve => {
      const done = (unexpected: boolean, failedResponse = false) =>
        resolve({ latency: performance.now() - start, unexpected, failedResponse });
      const req = request({
        host: '127.0.0.1', port, agent, method,
        path: dashboard ? tracer!.basePath + dashboardPaths[String(p.mode)] : deliberateFailure ? '/failure' : '/success',
        headers: { ...(body ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) } : {}),
          ...(dashboard ? (p.mode === 'html' || p.mode === 'health' ? {} : { cookie: 'tracernest_token=' + session }) :
            { authorization: secretMarker }) },
      }, res => {
        res.on('error', () => done(true));
        if (p.mode === 'stream' && res.statusCode === 200) {
          let events = '';
          res.on('data', (chunk: Buffer) => {
            events += chunk.toString();
            if (events.includes('event: log')) {
              done(false);
              req.destroy();
            }
          });
          return;
        }
        res.resume();
        res.on('end', () => done(res.statusCode !== (deliberateFailure ? 503 : 200), (res.statusCode ?? 0) >= 400));
      });
      req.setTimeout(15000, () => req.destroy());
      req.on('error', () => done(true));
      req.end(body);
    });
  };
  return {
    async run() {
      const started = performance.now();
      let next = 0;
      let intendedAt = 0;
      if (dashboard && (p.mode === 'active' || p.mode === 'stream')) active = setInterval(() => tracer!.log('info', 'active sample'), 5);
      const worker = async () => {
        while (next < count) {
          const index = next++;
          if (p.rate) {
            const at = started + intendedAt;
            const rate = Number(p.rate) * (p.ramp ? 1 + 3 * index / Math.max(1, count - 1) : 1);
            intendedAt += 1000 / rate;
            if (at > performance.now()) await delay(at - performance.now());
            scheduled = Math.max(scheduled, performance.now() - at);
          }
          const result = await send(index);
          latencies.push(result.latency);
          rejected += Number(result.unexpected);
          failedResponses += Number(result.failedResponse);
        }
      };
      try {
        if (p.burst) {
          for (let offset = 0; offset < count; offset += concurrency) {
            await Promise.all(Array.from({ length: Math.min(concurrency, count - offset) }, (_, i) => send(offset + i).then(result => {
              latencies.push(result.latency);
              rejected += Number(result.unexpected);
              failedResponses += Number(result.failedResponse);
            })));
            if (offset + concurrency < count) await delay(100);
          }
        } else await Promise.all(Array.from({ length: Math.min(count, concurrency) }, worker));
      } finally {
        clearInterval(active);
      }
      return { operations: count };
    },
    collect() {
      latencies.sort((a, b) => a - b);
      const percentile = (q: number) => latencies[Math.ceil(q * latencies.length) - 1];
      const errorRate = rejected / count;
      return {
        latencyMeanMs: latencies.reduce((sum, value) => sum + value, 0) / count,
        latencyP50Ms: percentile(.5), latencyP90Ms: percentile(.9), latencyP95Ms: percentile(.95),
        latencyP99Ms: percentile(.99), ...(latencies.length >= 1000 ? { latencyP999Ms: percentile(.999) } : {}),
        latencyMaxMs: percentile(1), unexpectedErrorRate: errorRate,
        httpFailureRate: failedResponses / count, maxDispatchLagMs: scheduled,
        sloExceeded: Number(percentile(.95) > 100 || errorRate > .01 || scheduled > 100),
      };
    },
    async verify() {
      if (dashboard) assert.equal(rejected, 0, 'Dashboard response did not match the expected status');
      if (spec.category === 'http' && concurrency <= 100) assert.equal(rejected, 0, 'Unexpected application response');
      if (!dashboard && tracer && rejected === 0) {
        const entries = tracer.ringBuffer.toArray();
        assert.equal(entries.length, count);
        if (p.verifyRedaction || p.encrypted) {
          const { FastCrypto } = await import('tracernest-logger');
        const recorded = entries.find(entry => entry.metadata?.http?.requestBody)?.metadata?.http;
          assert(recorded && recorded.headers && recorded.requestBody && recorded.responseBody);
          assert(!JSON.stringify(recorded).includes(secretMarker));
          for (const body of [recorded.requestBody, recorded.responseBody]) {
            const value: unknown = p.encrypted ? JSON.parse(FastCrypto.decrypt(body, tracerModule!.key)) : body;
            assert(JSON.stringify(value).includes('visible'));
            assert(!JSON.stringify(value).includes(secretMarker));
          }
        }
      }
    },
    async close() {
      agent.destroy();
      try { await closeServer(); } finally { tracer?.stop(); }
    },
  };
}

