import { setTimeout as delay } from 'node:timers/promises';
import { monitorEventLoopDelay, performance } from 'node:perf_hooks';
import { availableParallelism } from 'node:os';
import type { Distribution, Sample } from './model.mts';
import { describe } from './statistics.mts';

export interface Workload {
  run: () => { operations: number; metrics?: Record<string, number> } | Promise<{ operations: number; metrics?: Record<string, number> }>;
  collect?: () => Record<string, number>;
  verify?: () => void | Promise<void>;
  close?: () => void | Promise<void>;
}

export function distribution(values: number[]): Distribution {
  return describe(values);
}

export function summarize(samples: Sample[]): Record<string, Distribution> {
  if (!samples.length) return {};
  return Object.fromEntries(Object.keys(samples[0])
    .filter(key => samples.every(sample => Number.isFinite(sample[key])))
    .map(key => [key, distribution(samples.map(sample => sample[key]))]));
}

export async function measure(work: Workload): Promise<Sample> {
  if (!global.gc) throw new Error('Worker must run with explicit GC');
  global.gc();
  const histogram = monitorEventLoopDelay({ resolution: 10 });
  histogram.enable();
  await delay(12);
  histogram.reset();
  const startMemory = process.memoryUsage();
  let peakHeap = startMemory.heapUsed;
  let peakExternal = startMemory.external;
  const observe = () => {
    const memory = process.memoryUsage();
    peakHeap = Math.max(peakHeap, memory.heapUsed);
    peakExternal = Math.max(peakExternal, memory.external);
  };
  const timer = setInterval(observe, 25);
  const startLoop = performance.eventLoopUtilization();
  const startCpu = process.cpuUsage();
  const start = performance.now();
  try {
    const result = await work.run();
    const elapsedMs = performance.now() - start;
    const cpu = process.cpuUsage(startCpu);
    const eventLoopUtilization = performance.eventLoopUtilization(startLoop).utilization;
    clearInterval(timer);
    const endMemory = process.memoryUsage();
    observe();
    // Allow a blocked histogram timer to fire after synchronous workloads.
    await delay(12);
    global.gc();
    const recovered = process.memoryUsage();
    const sample: Sample = {
      ...result.metrics, elapsedMs, operations: result.operations,
      operationsPerSecond: result.operations * 1000 / elapsedMs,
      userCpuMs: cpu.user / 1000, systemCpuMs: cpu.system / 1000,
      normalizedCpuPercent: (cpu.user + cpu.system) / (elapsedMs * 10 * availableParallelism()),
      startRssBytes: startMemory.rss, endRssBytes: endMemory.rss,
      processHighWaterRssBytes: process.resourceUsage().maxRSS * 1024,
      startHeapBytes: startMemory.heapUsed, endHeapBytes: endMemory.heapUsed, observedPeakHeapBytes: peakHeap,
      heapDeltaBytes: endMemory.heapUsed - startMemory.heapUsed,
      postGcHeapDeltaBytes: recovered.heapUsed - startMemory.heapUsed,
      observedPeakExternalBytes: peakExternal, postGcHeapBytes: recovered.heapUsed, postGcRssBytes: recovered.rss,
      postGcExternalBytes: recovered.external, eventLoopUtilization,
    };
    if (histogram.count > 0) Object.assign(sample, {
      eventLoopMeanMs: histogram.mean / 1e6, eventLoopP95Ms: histogram.percentile(95) / 1e6,
      eventLoopP99Ms: histogram.percentile(99) / 1e6, eventLoopMaxMs: histogram.max / 1e6,
    });
    await work.verify?.();
    Object.assign(sample, work.collect?.());
    return sample;
  } finally {
    clearInterval(timer);
    histogram.disable();
  }
}

