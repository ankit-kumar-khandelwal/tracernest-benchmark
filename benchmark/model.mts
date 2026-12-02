export const profiles = ['quick', 'standard', 'full', 'publication', 'stress', 'endurance', 'storage', 'comparison', 'regression'] as const;
export type Profile = typeof profiles[number];
export type Status = 'passed' | 'failed' | 'skipped' | 'unsupported';

export interface Case {
  id: string;
  category: string;
  workload: string;
  operations: number;
  target?: string;
  baseline?: string;
  parameters?: Record<string, string | number | boolean>;
  unavailable?: { status: 'skipped' | 'unsupported'; reason: string };
}

export interface Sample {
  elapsedMs: number;
  operationsPerSecond: number;
  operations: number;
  [metric: string]: number;
}

export interface Distribution {
  min: number;
  max: number;
  median: number;
  standardDeviation: number;
  mean?: number;
  variance?: number;
  coefficientOfVariation?: number;
}

export interface Result extends Case {
  status: Status;
  reason?: string;
  samples?: Sample[];
  metrics?: Record<string, Distribution>;
}

export interface Environment {
  node: string;
  v8: string;
  platform: string;
  release: string;
  arch: string;
  cpu: string;
  logicalCpus: number;
  availableCpus: number;
  memoryBytes: number;
  runner: string | null;
  runnerImage: string | null;
  commit: string | null;
  runId: string | null;
  runUrl: string | null;
  runtimeFlags?: string[];
}

export interface Report {
  schemaVersion: 2;
  methodology: number;
  id: string;
  generatedAt: string;
  durationMs?: number;
  targeted?: boolean;
  profile: Profile;
  version: string;
  versions: Record<string, string>;
  sourceFingerprint?: string;
  npmInstallMs?: number;
  packageCompatibility?: Record<string, { node?: string; os?: string[]; cpu?: string[] }>;
  environment: Environment;
  settings: { warmups: number; iterations: number; gc: true; cooldownMs?: number; order?: 'catalog' | 'reverse'; warmupOperationCap?: number };
  results: Result[];
}

export interface RunReference {
  id: string;
  version: string;
  profile: Profile;
  generatedAt: string;
  path: string;
}

export interface Delta {
  id: string;
  baseline: string;
  runId?: string;
  throughputChangePercent: number;
  throughputDegradationPercent: number;
  additionalLatencyMs?: number;
  changes: Record<string, number>;
}

export const methodology = 6;
export const versionPattern = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;

