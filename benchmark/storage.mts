import assert from 'node:assert/strict';
import { existsSync, statSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { setImmediate as yieldLoop, setTimeout as delay } from 'node:timers/promises';
import { createPool, type RowDataPacket } from 'mysql2/promise';
import { PgPool, SqlStore, type LogEntry } from 'tracernest-logger';
import type { Case } from './model.mts';
import type { Workload } from './measure.mts';

const epoch = 1700000000000;
const now = epoch + 10000;
const sample = (i: number): LogEntry => ({
  id: 'benchmark-' + i, timestamp: epoch + i, expiresAt: i % 2 === 0 ? now + 100 : undefined,
  level: i % 2 === 0 ? 'warn' : 'info', source: 'api', message: 'synthetic record ' + i, raw: 'synthetic record ' + i,
  metadata: { sequence: i },
});

export async function storageWorkload(spec: Case, dir: string, count: number): Promise<Workload> {
  const mode = spec.parameters?.mode;
  const adapter = spec.parameters?.adapter;
  if (adapter !== 'sqlite') return remoteWorkload(dir, String(adapter), String(mode), count);
  let store = new SqlStore({ dataDir: dir });
  const seeded = 500;
  const insert = mode === 'insert' || mode === 'bulk-loop' || mode === 'concurrent-callers';
  if (!insert) for (let i = 0; i < seeded; i++) store.saveLog(sample(i));
  const suffixes = ['', '-wal', '-shm'];
  const size = () => suffixes.reduce((sum, suffix) => {
    const file = store.getSqliteFilePath() + suffix;
    return sum + (existsSync(file) ? statSync(file).size : 0);
  }, 0);
  const before = size();
  let result = 0;
  const expected = mode === 'cleanup' ? seeded / 2 : mode === 'restart' ? seeded : mode === 'retrieve' ? 25 : mode === 'date-range' ? 11 : 10;
  return {
    async run() {
      if (insert) {
        const stride = mode === 'insert' ? 1 : 50;
        for (let start = 0; start < count; start += stride) {
          for (let i = start; i < Math.min(start + stride, count); i++) store.saveLog(sample(i));
          if (mode === 'concurrent-callers') await yieldLoop();
        }
      } else if (mode === 'restart') {
        store.close();
        store = new SqlStore({ dataDir: dir });
        result = store.getLogsCount();
      } else if (mode === 'cleanup') {
        result = store.purgeExpiredLogs(now + 100);
      } else {
        for (let i = 0; i < count; i++) {
          result += mode === 'retrieve' ? store.getRecentLogs(25, now).length :
            store.queryLogs(mode === 'filter' ? { level: 'warn', limit: 10 } :
              mode === 'pagination' ? { offset: 50 + (i % 10), limit: 10 } :
              { from: epoch + 10, to: epoch + 20, limit: 25 }, now).logs.length;
        }
      }
      return { operations: mode === 'cleanup' ? result : count,
        metrics: { databaseBytesBefore: before, databaseBytesAfter: size() } };
    },
    verify() {
      if (insert) assert.equal(store.getLogsCount(), count);
      else assert.equal(result, mode === 'cleanup' || mode === 'restart' ? expected : expected * count);
    },
    close() { store.close(); },
  };
}

async function remoteWorkload(dir: string, adapter: string, mode: string, count: number): Promise<Workload> {
  assert(process.env.BENCH_DATABASES === '1');
  const prefix = 'bench_' + randomUUID().replaceAll('-', '').slice(0, 12) + '_';
  const mysql = adapter === 'mysql';
  const timescale = adapter === 'timescale';
  const host = '127.0.0.1';
  const database = 'benchmark';
  const connections = 4;
  const myPool = mysql ? createPool({
    host, port: 3306, user: 'benchmark', password: 'benchmark-local', database, connectionLimit: connections,
    connectTimeout: 5000,
  }) : undefined;
  const pgPool = !mysql ? new PgPool({
    host, port: timescale ? 5433 : 5432, user: 'benchmark', password: 'benchmark-local', database,
    max: connections, ssl: false, connectionTimeoutMillis: 5000,
  }) : undefined;
  const rows = async (query: string): Promise<Array<Record<string, unknown>>> =>
    myPool ? (await myPool.query<RowDataPacket[]>(query))[0] : (await pgPool!.query(query)).rows;
  const table = prefix + 'logs';
  const seeded = 500;
  const readMode = ['retrieve', 'filter', 'pagination', 'date-range', 'cleanup'].includes(mode);
  let unavailable = false;
  let rejectedQueries = 0;
  let pendingQueries = 0;
  let peakPendingQueries = 0;
  const instrumented = {
    async query(sql: string, params: Array<string | number | null> = []) {
      if (unavailable) {
        rejectedQueries++;
        throw new Error('Synthetic unavailability at the adapter boundary');
      }
      pendingQueries++;
      peakPendingQueries = Math.max(peakPendingQueries, pendingQueries);
      try {
        if (mode === 'slow-pool' && /^\s*INSERT INTO/i.test(sql)) await delay(25);
        return await (myPool ? myPool.query(sql, params) : pgPool!.query(sql, params));
      }
      finally { pendingQueries--; }
    },
  };
  let store: SqlStore | undefined;
  const open = async () => {
    const config = { dataDir: dir, tablePrefix: prefix };
    store = myPool ? new SqlStore({ ...config, dialect: 'mysql', mysql: { pool: instrumented, database } }) :
      new SqlStore({ ...config, dialect: 'postgres',
        postgres: { pool: instrumented, database, ...(timescale ? { timescaledb: { enabled: true, createExtension: true, strict: true } } : {}) } });
    if (mysql) await store.initMySql();
    else await store.initPostgres();
    if (!mysql) assert(store.checkHealth().connected);
    if (timescale) {
      assert(store.isTimescaleDbActive());
      assert.equal((await rows("SELECT 1 FROM timescaledb_information.hypertables WHERE hypertable_name = '" + table + "'")).length, 1);
    }
    await rows('SELECT COUNT(*) AS total FROM ' + table);
  };
  const cleanup = async () => {
    store?.close();
    try {
      for (const suffix of ['logs', 'users', 'alerts', 'alert_configs', 'audit', 'audit_logs', 'system_meta', 'meta']) {
        await rows('DROP TABLE IF EXISTS ' + prefix + suffix);
      }
    } finally { await (myPool ? myPool.end() : pgPool!.end()); }
  };
  const total = async () => Number((await rows('SELECT COUNT(*) AS total FROM ' + table))[0].total);
  const waitFor = async (expected: number) => {
    const deadline = performance.now() + 12000;
    while (await total() < expected) {
      if (performance.now() >= deadline) throw new Error('Remote persistence did not reach the expected record count');
      await delay(10);
    }
  };
  const relationBytes = async () => Number((await rows(myPool
    ? "SELECT DATA_LENGTH + INDEX_LENGTH AS bytes FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = '" + table + "'"
    : "SELECT " + (timescale ? "hypertable_size('" : "pg_total_relation_size('") + table + "') AS bytes"))[0]?.bytes ?? 0);
  let databaseBytesBefore: number | undefined;
  let databaseBytesAfter: number | undefined;
  let retrieved = 0;
  try {
    if (mode !== 'initialization') await open();
    if (mode !== 'initialization') databaseBytesBefore = await relationBytes();
    if (mode === 'restart' || readMode) {
      const size = readMode ? seeded : 1;
      for (let i = 0; i < size; i++) store!.saveLog(sample(i));
      await waitFor(size);
    }
  } catch (error) {
    await cleanup().catch(() => undefined);
    throw error;
  }
  return {
    async run() {
      if (mode === 'initialization') await open();
      else if (mode === 'restart') {
        store!.close();
        await open();
      } else if (mode === 'pool-outage') {
        unavailable = true;
        try { store!.saveLog(sample(0)); } finally { unavailable = false; }
        store!.saveLog(sample(1));
        await waitFor(1);
      } else if (mode === 'cleanup') {
        retrieved = store!.purgeExpiredLogs(now + 100);
        const deadline = performance.now() + 12000;
        while (await total() > seeded / 2) {
          if (performance.now() >= deadline) throw new Error('Remote TTL cleanup did not complete');
          await delay(10);
        }
      } else if (readMode) {
        for (let i = 0; i < count; i++) {
          const result = mode === 'retrieve' ? store!.getRecentLogs(25, now) :
            store!.queryLogs(mode === 'filter' ? { level: 'warn', limit: 10 } :
              mode === 'pagination' ? { offset: 50 + i % 10, limit: 10 } :
              { from: epoch + 10, to: epoch + 20, limit: 25 }, now).logs;
          retrieved += result.length;
        }
      } else {
        const stride = mode === 'concurrent-replication' || mode === 'slow-pool' ? 25 : 1;
        for (let start = 0; start < count; start += stride) {
          for (let i = start; i < Math.min(start + stride, count); i++) store!.saveLog(sample(i));
          if (stride === 1) await waitFor(start + 1);
          else await yieldLoop();
        }
        await waitFor(count);
      }
      return { operations: mode === 'cleanup' ? retrieved : count, metrics: { configuredConnections: connections,
        peakPendingQueries, rejectedQueries } };
    },
    async verify() {
      databaseBytesAfter = await relationBytes();
      if (mode === 'pool-outage') {
        assert(rejectedQueries > 0);
        const persisted = await rows('SELECT id FROM ' + table);
        assert.deepEqual(persisted.map(row => row.id), ['benchmark-1']);
      } else if (mode === 'cleanup') {
        assert.equal(retrieved, seeded / 2);
        assert.equal(await total(), seeded / 2);
      } else if (readMode) {
        assert.equal(retrieved, count * (mode === 'retrieve' ? 25 : mode === 'date-range' ? 11 : 10));
      } else assert.equal(await total(), mode === 'initialization' ? 0 : count);
    },
    collect() {
      return { ...(databaseBytesBefore === undefined ? {} : { databaseBytesBefore }),
        ...(databaseBytesAfter === undefined ? {} : { databaseBytesAfter }) };
    },
    close: cleanup,
  };
}

