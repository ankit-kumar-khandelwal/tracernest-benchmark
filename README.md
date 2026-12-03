# TracerNest Benchmark Portal

The portal is a static React and TypeScript application. Benchmark workers run on demand in Node.js. GitHub Pages serves the build and its generated JSON without a hosted API or database.

## Run locally

Use the Node.js version in [.node-version](.node-version). On Windows PowerShell, use `npm.cmd` if execution policy blocks `npm`.

```sh
npm ci --ignore-scripts
npm test
npm run typecheck
npm run benchmark -- --profile standard
npm run dev
```

The runner resolves the npm `latest` dist-tag by default and installs the exact version without changing the committed manifest or lockfile. Use `--version 2.0.1` for a specific published release or `--installed` to use the current install without network access. The offline mode omits npm tarball sizes. `--samples` accepts 2–30 and defaults to 3, or 10 for Publication. `--iterations` is an alias. `--cooldown-ms` and `--order catalog|reverse` control pacing and ordering. `--warmups` accepts 1–5 and defaults to 1. `--no-publish` retains only the raw local run. `--report-dir` selects another publication directory. Use a repeatable `--case <id>` for targeted diagnostics. Targeted runs save raw data and leave the published indexes unchanged.

| Profile | Workloads |
| --- | --- |
| `quick` | Logging, Express smoke pair, idle memory, startup and package footprint |
| `standard` | Throughput, Express latency, idle CPU and memory, 5,000-record retention and event-loop behavior |
| `full` | Expanded logging, HTTP, dashboard, storage, encryption, redaction, stress, fault and comparison workloads, plus a one-minute soak |
| `publication` | Full workload catalog with 10 independent samples by default. Run explicitly. |
| `stress` | Isolated loopback concurrency, request bursts, and constant and ramped arrival schedules |
| `endurance` | 1, 5, 15, 30 and 60 minutes of logging at a target of 2,000 logs/s per measured iteration |
| `storage` | SQLite and optional MySQL, PostgreSQL and TimescaleDB mirrors |
| `comparison` | Basic logger workloads and package footprints |
| `regression` | Standard workloads under a separate profile for comparing releases |

GitHub-hosted benchmark workflows keep remote database services disabled. Profiles that include MySQL, PostgreSQL, and TimescaleDB record those cases as skipped with a reason and still run SQLite. Run remote storage scenarios locally against the supplied disposable services. Ports are bound to loopback. SQLite scenarios use disposable files even when the services are disabled.

```sh
docker compose -f benchmark/compose.yml up --wait
BENCH_DATABASES=1 npm run benchmark -- --profile storage
docker compose -f benchmark/compose.yml down -v
```

Set `$env:BENCH_DATABASES = '1'` in PowerShell. The remote suites use fixed local-only fixtures and separate randomly named tables. Remote write timing includes polling until the DB confirms the expected record count. Public `SqlStore` retrieval uses the SQLite fast tier, including in the mirrored configurations. The injected pool-outage scenario tests app continuity and a successful new write after restoring the adapter boundary.

## Measurement and interpretation

- Each measured iteration runs in a fresh process. A short warm-up executes before measurement in the same process with fresh state for the measured operation. Startup and import use fresh processes. Cleanup and result assertions are outside the measured interval except where the operation itself is shutdown or recovery.
- Reports include the median, min, max and population standard deviation across measured samples. HTTP latency uses nearest-rank percentiles per sample. HTTP throughput counts attempted requests and reports expected failure responses separately from unexpected errors.
- The HTTP client and server share one loopback process. CPU, RSS and event-loop metrics reflect both. Requests use the same payload and schedule within each baseline pair. Fastify uses an `onRequest` hook with TracerNest’s raw middleware. No live traffic is used.
- Normalized CPU percent divides process CPU time by elapsed time and Node’s available parallelism. Observed heap and external peaks use periodic snapshots and endpoints, so short-lived peaks can be missed. RSS high-water includes warm-up and setup. Post-GC measurements occur while the measured workload’s state is retained.
- FIFO checks verify every retained sequence ID after up to 10× capacity. For the 5,000 limit, compare post-GC memory at 1×, 5× and 10×. TracerNest’s recent timestamp tracking is separate from retained log entries, so a bounded record count alone cannot establish bounded process memory.
- Load cases flag a sample when P95 exceeds 100 ms, unexpected errors exceed 1%, or dispatch lag exceeds 100 ms. Returned HTTP 503 responses intentionally requested by the fixture do not contribute to unexpected errors. The portal shows the highest tested constant rate that passed every sample. That rate does not establish a production capacity limit.
- Logging comparison rows use an in-process ring for TracerNest, a counting writable for formatted logger output, and an asynchronous in-memory Errsole sink. They represent configured code paths with different sink semantics. Unsupported capabilities are shown as N/A.
- TracerNest programmatic logging retains metadata directly. Terminal redaction, HTTP body and header capture, encrypted HTTP capture, and standalone AES-256-GCM are separate workloads.
- CI runner results vary with scheduling and hardware. Regression requires matching methodology, profile, iteration settings, package versions other than TracerNest, workload inputs, and runner fingerprint. Even matching fingerprints do not control shared-host contention. A regression run needs a prior release benchmarked with the same regression profile.

## Reports and GitHub Pages

A validated run publishes to `public/benchmarks/`. The bundle contains `latest.json`, `history.json`, `versions/{version}.json`, `runs/{id}.json`, `summary.md`, `comparison.json`, `regression.json` and `environment.json`. Failed results remain in `.benchmark-tmp/raw/` with a per-case status and cannot replace a validated publication. Original logging reports remain available under their legacy paths.

```sh
npm run build
npm run preview
```

1. Push the repository and enable **GitHub Actions** under **Settings → Pages → Build and deployment**.
2. Review and approve report changes separately from code deployment. The benchmark workflow uploads artifacts without writing to the repository. The build validates the reviewed report bundle and generates its integrity manifest.
3. **Generate benchmark artifacts** runs Standard on its schedule and supports manual suite selection. Full and Publication are manual choices. After approval, run **Deploy approved portal to Pages** on the default branch. Configure the Pages environment and custom domain only when authorized.
4. To trigger after successful npm publication, have the release workflow send this repository a `repository_dispatch` of type `tracernest-npm-published` with `client_payload.version` set to the published version. Give the sender a token authorized for the benchmark repository.

Read-only CI validates code, data and responsive behavior independently. The benchmark workflow starts disposable database services for Storage, Full and Publication, and uploads raw and validated outputs. The Pages workflow publishes only the reviewed checkout.


## Reading the comparison dashboard

Choose Structured logs, Plain logs or Capability coverage to see the configured logger workloads in one published run. The chart ranks measured medians according to the selected metric. The table labels higher or lower preferred values, shows favorable changes or trade-offs against declared baselines when available, and discloses differing sink semantics. Use the search and status filters to narrow the table. Select a logger or workload to see the measured range, standard deviation and workload settings. Use the published run selector to review earlier results and their raw JSON.

For focused configurations, pass `--case <id>` and `--config <file>`. The file maps those selected case IDs to numeric overrides for parameters the workload already defines, such as `cap`, `bytes`, `durationMs`, or `concurrency`. This mode writes diagnostics only. Output sinks are chosen by the workload adapter. See [artifact formats](docs/RESULT_SCHEMA.md) and the [public methodology](public/methodology.html).

Run `npm run lint`, `npm run typecheck`, `npm test`, `npm run validate:artifacts`, and `npm run build`. Install Chromium with `npx playwright install chromium` before `npm run test:browser`. Set `PLAYWRIGHT_BROWSERS_PATH` consistently if using a project-local browser cache.

## Benchmark portal UI

See [the redesign report](docs/UI_REVAMP_REPORT.md) for the component and theme organization, verdict rules, data sources, local QA commands and deployment details.
