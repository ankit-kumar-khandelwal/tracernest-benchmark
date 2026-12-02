import type { Case } from './model.mts';

const ranges: Record<string, [number, number]> = {
  cap: [1, 100_000], concurrency: [1, 1000], bytes: [1, 1_048_576], durationMs: [100, 3_600_000],
  targetLogsPerSecond: [1, 50_000], rate: [1, 10_000], size: [1, 100_000],
};

export function configureCases(plan: Case[], input: unknown): Case[] {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Expected a case ID to parameter overrides object.');
  const changes = new Map(Object.entries(input));
  const configured = plan.map(workload => {
    if (!changes.has(workload.id)) return workload;
    const overrides = changes.get(workload.id);
    changes.delete(workload.id);
    if (workload.unavailable || !overrides || typeof overrides !== 'object' || Array.isArray(overrides)) {
      throw new Error('Cannot configure workload ' + workload.id);
    }
    const parameters = { ...workload.parameters };
    for (const [key, value] of Object.entries(overrides)) {
      const bounds = ranges[key];
      if (!bounds || typeof parameters[key] !== 'number' || typeof value !== 'number' || !Number.isInteger(value) || value < bounds[0] || value > bounds[1]) {
        throw new Error('Invalid ' + key + ' for ' + workload.id);
      }
      parameters[key] = value;
    }
    return { ...workload, parameters };
  });
  if (changes.size) throw new Error('Unknown workload in configuration.');
  return configured;
}

