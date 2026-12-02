import assert from 'node:assert/strict';
import { execFileSync, fork } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { arch, availableParallelism, cpus, platform, release, totalmem } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import { catalog } from './catalog.mts';
import { summarize } from './measure.mts';
import { methodology, profiles, versionPattern, type Case, type Profile, type Report, type Sample } from './model.mts';
import { publish, validate, writeJson } from './reports.mts';
import { configureCases } from './configuration.mts';

const root = fileURLToPath(new URL('../', import.meta.url));
const workerFile = fileURLToPath(new URL('./worker.mts', import.meta.url));

function integer(value: string | undefined, fallback: number, least: number, most: number, label = 'benchmark iteration setting') {
  const number = value === undefined ? fallback : Number(value);
  assert(Number.isInteger(number) && number >= least && number <= most,
    'Invalid ' + label + ': expected an integer between ' + least + ' and ' + most + ' (received ' + String(value) + ').');
  return number;
}

function installedManifest(packageName: string): { version: string; engines?: { node?: string }; os?: string[]; cpu?: string[] } {
  return JSON.parse(readFileSync(join(root, 'node_modules', packageName, 'package.json'), 'utf8'));
}

function sourceFingerprint() {
  const hash = createHash('sha256');
  const files = readdirSync(join(root, 'benchmark')).filter(name => /\.(mts|cjs|yml)$/.test(name) && !name.endsWith('.test.mts')).sort();
  for (const file of [...files.map(name => 'benchmark/' + name), 'package-lock.json']) {
    hash.update(file).update('\0');
    hash.update(readFileSync(join(root, file), 'utf8').replaceAll('\r\n', '\n'));
  }
  return hash.digest('hex');
}

function npm(args: string[]) {
  assert(process.env.npm_execpath, 'Run this command through npm run benchmark');
  return execFileSync(process.execPath, [process.env.npm_execpath, ...args], {
    cwd: root, encoding: 'utf8', timeout: 180000, windowsHide: true,
    env: { ...process.env, npm_config_cache: join(root, '.npm-cache') },
  });
}

function child<T>(args: string[], timeout: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const process = fork(workerFile, args, { cwd: root, execArgv: ['--expose-gc'],
      stdio: ['ignore', 'ignore', 'inherit', 'ipc'], timeout, killSignal: 'SIGKILL' });
    let response: T | { error: string } | undefined;
    process.once('message', (message: T | { error: string }) => { response = message; });
    process.once('error', () => reject(new Error('Worker could not be started.')));
    process.once('exit', (code, signal) => {
      if (code === 0 && response && !('error' in (response as object))) resolve(response as T);
      else reject(new Error(response && 'error' in (response as object)
        ? (response as { error: string }).error : 'Worker exited before returning a result (' + (signal ?? code) + ').'));
    });
  });
}

function commit() {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA;
  try { return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, stdio: ['ignore', 'pipe', 'ignore'], encoding: 'utf8' }).trim(); }
  catch { return null; }
}

function runUrl() {
  const { GITHUB_SERVER_URL, GITHUB_REPOSITORY, GITHUB_RUN_ID } = process.env;
  return GITHUB_SERVER_URL === 'https://github.com' && /^[\w.-]+\/[\w.-]+$/.test(GITHUB_REPOSITORY ?? '') && /^\d+$/.test(GITHUB_RUN_ID ?? '')
    ? GITHUB_SERVER_URL + '/' + GITHUB_REPOSITORY + '/actions/runs/' + GITHUB_RUN_ID : null;
}

async function main() {
  const { values } = parseArgs({ options: {
    profile: { type: 'string', default: 'quick' }, version: { type: 'string' },
    iterations: { type: 'string' }, samples: { type: 'string', short: 's' }, warmups: { type: 'string' }, 'cooldown-ms': { type: 'string' },
    case: { type: 'string', multiple: true }, config: { type: 'string' }, order: { type: 'string', default: 'catalog' },
    'report-dir': { type: 'string' }, installed: { type: 'boolean' }, 'no-publish': { type: 'boolean' },
    help: { type: 'boolean', short: 'h' },
  } });
  if (values.help) {
    console.log([
      'Usage: npm run benchmark -- [options]',
      '',
      'Options:',
      '  -s, --samples <n>     Number of measured samples per case (2-100; default: 10 for publication, 3 otherwise)',
      '      --iterations <n>  Alias for --samples',
      '      --profile <name>  quick | standard | full | publication (default: quick)',
      '      --warmups <n>     Warm-up iterations per case (1-5; default: 1)',
      '      --cooldown-ms <n> Cooldown delay between samples in ms (0-60000; default: 0)',
      '      --case <id>       Run only specific workload case ID(s) (repeatable)',
      '      --installed       Use the currently installed tracernest-logger package',
      '      --no-publish      Save raw report in .benchmark-tmp/raw without publishing to public/benchmarks',
      '',
      'Examples:',
      '  npm run benchmark -- --profile quick --samples 5 --installed',
      '  npm run benchmark -- -s 10 --profile standard --installed',
      '  SAMPLES=5 npm run benchmark -- --installed',
    ].join('\n'));
    return;
  }
  const profile = values.profile as Profile;
  assert(profiles.includes(profile), 'Unknown benchmark profile');
  assert(!values.samples || !values.iterations, 'Use either --samples or --iterations');
  const rawSamples = values.samples ?? values.iterations ?? process.env.SAMPLES ?? process.env.npm_config_samples;
  const iterations = integer(rawSamples, profile === 'publication' ? 10 : 3, 2, 100, '--samples');
  const warmups = integer(values.warmups, 1, 1, 5, '--warmups');
  const cooldownMs = integer(values['cooldown-ms'], 0, 0, 60_000, '--cooldown-ms');
  const order = values.order;
  assert(order === 'catalog' || order === 'reverse', 'Expected --order catalog or reverse');
  const requested = values.version || process.env.TRACERNEST_VERSION;
  assert(!requested || versionPattern.test(requested), 'Expected an exact npm package version');
  const version = values.installed ? installedManifest('tracernest-logger').version :
    requested ?? JSON.parse(npm(['view', 'tracernest-logger@latest', 'version', '--json']));
  assert(typeof version === 'string' && versionPattern.test(version), 'Registry returned an invalid release');
  assert(!requested || requested === version, 'Installed TracerNest version does not match the requested version');
  let installationMs: number | undefined;
  if (!values.installed) {
    const start = performance.now();
    npm(['install', '--ignore-scripts', '--no-save', '--package-lock=false', 'tracernest-logger@' + version]);
    installationMs = performance.now() - start;
    assert.equal(installedManifest('tracernest-logger').version, version);
  }

  const planned = catalog(profile);
  const selectedCases = new Set(values.case ?? []);
  let cases = selectedCases.size ? planned.filter(spec => selectedCases.has(spec.id)) : planned;
  assert(!selectedCases.size || cases.length === selectedCases.size, 'Unknown case for the selected profile');
  assert(!values.config || selectedCases.size > 0, '--config requires explicit --case selection');
  if (values.config) cases = configureCases(cases, JSON.parse(readFileSync(resolve(values.config), 'utf8')));
  if (order === 'reverse') cases.reverse();
  const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { dependencies: Record<string, string> };
  const dependencies = Object.keys(manifest.dependencies).sort().map(name => [name, installedManifest(name)] as const);
  const versions = Object.fromEntries(dependencies.map(([name, metadata]) => [name, metadata.version]));
  const packageCompatibility = Object.fromEntries(dependencies.map(([name, metadata]) => [name, {
    node: metadata.engines?.node, os: metadata.os, cpu: metadata.cpu,
  }]));
  const id = randomUUID();
  const runStart = performance.now();
  const report: Report = {
    schemaVersion: 2, methodology, id, generatedAt: new Date().toISOString(), profile, version, versions,
    ...(selectedCases.size ? { targeted: true } : {}),
    sourceFingerprint: sourceFingerprint(), npmInstallMs: installationMs, packageCompatibility,
    settings: { iterations, warmups, gc: true, cooldownMs, order, warmupOperationCap: 1000 },
    environment: {
      node: process.version, v8: process.versions.v8, platform: platform(), release: release(), arch: arch(),
      cpu: cpus()[0]?.model ?? 'Unknown', logicalCpus: cpus().length, availableCpus: availableParallelism(),
      memoryBytes: totalmem(), runner: process.env.RUNNER_ENVIRONMENT ?? null, runnerImage: process.env.ImageVersion ?? null,
      commit: commit(), runId: process.env.GITHUB_RUN_ID ?? null, runUrl: runUrl(), runtimeFlags: ['--expose-gc'],
    },
    results: [],
  };
  const invoke = (spec: Case, warmupCount: number) => child<{ sample: Sample }>(
    ['sample', JSON.stringify(spec), String(spec.operations), String(warmupCount)],
    Math.max(120000, Number(spec.parameters?.durationMs ?? 0) + 120000),
  );
  for (const spec of cases) {
    console.log(spec.id);
    if (spec.unavailable) {
      report.results.push({ ...spec, ...spec.unavailable });
      continue;
    }
    const samples: Sample[] = [];
    try {
      const cold = spec.category === 'footprint' || spec.category === 'startup';
      let packageSize: Record<string, number> = {};
      if (spec.category === 'footprint' && !values.installed) {
        const [pack] = JSON.parse(npm(['pack', spec.target + '@' + versions[spec.target!], '--dry-run', '--json', '--ignore-scripts']));
        assert(Number.isFinite(pack.size) && Number.isFinite(pack.unpackedSize));
        packageSize = { compressedBytes: pack.size, unpackedBytes: pack.unpackedSize };
      }
      if (cold) for (let n = 0; n < warmups; n++) await child(['cold', spec.target!], 30000);
      for (let n = 0; n < iterations; n++) {
        if (cooldownMs) await delay(cooldownMs);
        const { sample } = await invoke(spec, cold ? 0 : warmups);
        if (cold) {
          const { importMs } = await child<{ importMs: number }>(['cold', spec.target!], 30000);
          sample.coldImportMs = importMs;
        }
        samples.push(Object.assign(sample, packageSize));
      }
      report.results.push({ ...spec, status: 'passed', samples, metrics: summarize(samples) });
    } catch (error) {
      const reason = error instanceof Error && /^Worker|^Workload/.test(error.message) ? error.message : 'Benchmark dependency or registry step failed.';
      report.results.push({ ...spec, status: 'failed', reason, ...(samples.length ? { samples } : {}) });
      console.error(spec.id, reason);
    }
  }

  const rawPath = join(root, '.benchmark-tmp', 'raw', id + '.json');
  report.durationMs = performance.now() - runStart;
  await writeJson(rawPath, report);
  console.log('Raw report saved to', rawPath);
  if (report.results.some(result => result.status === 'failed')) throw new Error('Benchmark failed. Published data was preserved.');
  assert.equal(sourceFingerprint(), report.sourceFingerprint, 'Benchmark sources changed during the run');
  validate(report, cases);
  if (!values['no-publish'] && !selectedCases.size) {
    await publish(resolve(root, values['report-dir'] ?? 'public/benchmarks'), report, cases);
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });

