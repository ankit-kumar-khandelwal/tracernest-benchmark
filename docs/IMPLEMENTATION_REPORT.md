# TracerNest Benchmark Portal implementation report

## Executive summary and release readiness

The existing React, Vite and Node.js system now validates measured reports, separates benchmark generation from deployment, and supports a structured, reproducible public review. The static build and Chromium checks pass locally. Full public-release acceptance still depends on the P0 items recorded below. This checkout was not committed, pushed or deployed.

## Existing architecture and evidence

The Vite application renders historical JSON from static hosting. The Node launcher starts isolated workers for each independent measured sample and uses the released TracerNest npm package. Workload adapters, HTTP fixtures and optional disposable databases live in the benchmark engine. The report publisher archives run UUIDs and writes latest, version and history indexes.

The original current archive contains 252 cases with 180 measured, 33 skipped and 39 unsupported. Its measured workloads have two independent samples. The archive stays available with a preliminary label. SHA-256 comparisons confirmed that all 12 public files present before this work remained byte-identical. The project directory has no Git metadata, so Git working-tree and final diff inspection were unavailable.

## Requirement coverage

- Implemented and verified locally (30) — FR-001, FR-002, FR-003, FR-009, FR-010, FR-011, FR-012, UI-001, UI-002, UI-003, UI-004, UI-005, UI-006, BE-001, BE-004, BE-005, DATA-001, DATA-002, DATA-003, DATA-004, DATA-005, NFR-004, NFR-005, SEO-001, SEO-002, CI-003, CI-004, TEST-001, TEST-002, TEST-003.
- Remaining or partially implemented (12) — FR-004, FR-005, FR-006, FR-007, FR-008, BE-002, BE-003, NFR-001, NFR-002, NFR-003, CI-001, CI-002.

The [requirement matrix](REQUIREMENTS_STATUS.md) records priority, gaps, affected paths, acceptance and evidence for every ID. The [implementation plan](IMPLEMENTATION_PLAN.md) records phased validation and remaining release gates.

## Implementation and measurement changes

- Publication plans the Full catalog and defaults to 10 independent samples. CLI controls support sample count, warm-ups, cooldown, order, and bounded case-specific overrides for diagnostics. No full expensive suite ran.
- New runs record orchestration duration and worker GC flags. Measured process isolation, separate warm-up state, workload timeouts and per-case fault handling are retained. Diagnostic output preserves completed samples and cases without replacing a published report.
- Shared schema parsing rejects invalid reports and indexes, unsafe action links and invalid metric inputs. Build validation recomputes historic aggregates and compares the current index, archive, and sidecars. The build writes a versioned SHA-256 manifest to its output directory.
- Statistics use observed finite samples. New reports add mean, population variance and CV where meaningful. New HTTP P99.9 uses observed requests and is omitted for samples below 1,000 requests. The portal preserves existing summaries and separates unsupported or missing values from measured zero.
- Results explain per-adapter input structure, output, formatting, retention and completion semantics. TracerNest retains a searchable bounded ring. Other configured comparison paths count and discard deliveries. These paths share inputs and have different work and output. New logging samples distinguish processed, retained, evicted, persisted and discarded counts.

## Website, accessibility and SEO

The project retains its green and mint branding, navigation header and desktop sidebar. Narrow charts place metric values above the bars to prevent clipping. Mobile and tablet retain a native dialog drawer with keyboard dismissal, focus restoration and an independently scrollable menu. Desktop uses a wider content area. Results expose filtered charts and tables, workload and raw sample inspection, compatible historical analysis, CSV, JSON and configuration.

Lazy chunks load sample charts and history analysis when requested. Charts expose units, named observations and tables. Observed memory checkpoints and offered-load latency are presented as such. Archived percentiles do not reconstruct raw latency distributions. The static site includes unique page titles, canonical and social metadata, structured data, sitemap, robots and a crawlable results summary. The [public methodology](../public/methodology.html) documents calculations and discloses TracerNest project maintenance.

## Actual verification

- Clean `npm ci --ignore-scripts` passed in an isolated workspace copy. An earlier in-place install encountered a Windows native-module lock and was recovered.
- `npm run lint`, `npm run typecheck`, `npm test` and `npm run validate:artifacts` passed. Node reported 11 tests passed, including representative real worker workloads.
- A targeted HTTP case produced 1,000 real latency observations per sample across two samples with recorded P99.9. It also verified custom payload and concurrency settings. Its diagnostic run is e5f1fc3a-46b1-4faa-8462-cf294ee93e81.
- The targeted Publication case `comparison/structured/tracernest-logger` completed ten independent samples. It wrote diagnostics, with a 10,000-record accounting check, under run ID `d1e1b1e6-fb00-4882-a17b-0e51ee126d0e`.
- `npm run build` produced a GitHub Pages-compatible static site and verified artifact digests. No benchmark artifact was promoted.
- Chromium Playwright passed 12 tests. Widths checked were 320, 375, 390, 480, 768, 1024, 1280, 1440, 1920 and 2560 px. Browser tests exercised geometry, keyboard drawer behavior, table and chart filtering, sorting, sample chart rendering, historical compatibility, raw downloads and malformed-input recovery.
- Lighthouse 13.6.0 measured the built site locally with mobile emulation. Initial scores were Performance 90, Accessibility 100, Best Practices 100 and SEO 100. LCP was 1.66 s and CLS 0. Field INP was not measured. After deferring offscreen layout and fixing chart button names, the final scores were Performance 99, Accessibility 100, Best Practices 100 and SEO 100. Final LCP was 1.42 s and CLS was 0.038. The chart button label audit passed. The final Chromium suite passed again with 12 tests.
- npm audit after dependency updates reported 0 critical, 3 high and 4 moderate advisories. Remaining findings are in the benchmark dependency tree and still need review.

### Responsive evidence

[390 px mobile](screenshots/portal-390.png) · [390 px chart](screenshots/comparison-390.png) · [390 px drawer](screenshots/drawer-390.png) · [768 px tablet](screenshots/portal-768.png) · [1440 px desktop](screenshots/portal-1440.png)

## Files created and modified

- Documentation and evidence — README.md, PROGRESS.md, docs/REQUIREMENTS_STATUS.md, docs/IMPLEMENTATION_PLAN.md, docs/IMPLEMENTATION_REPORT.md, docs/RESULT_SCHEMA.md and docs/screenshots.
- Frontend and static site — index.html, src/main.tsx, src/analysis.mts, src/styles.css, src/disclosure.mts, src/exports.mts, src/observations.tsx, src/history-analysis.tsx, public/methodology.html, public/robots.txt and public/sitemap.xml.
- Engine and data — benchmark/model.mts, catalog.mts, run.mts, worker.mts, measure.mts, workloads.mts, http.mts, reports.mts, reports.test.mts, schema.mts, schema.test.mts, statistics.mts, units.mts, compatibility.mts, configuration.mts and artifacts.mts.
- Tooling — package.json, package-lock.json, tsconfig.json, qa/playwright.config.mts, qa/portal.spec.mts, qa/run-browser.mts and the benchmark, CI and Pages workflows.

## Known limitations, blockers and compatibility

- Current public evidence remains preliminary. A full ten-sample Publication dataset requires a separately approved benchmark run. The Docker daemon was unavailable for temporary remote database verification. The checkout has no Git metadata or authorized GitHub deployment context.
- Equivalent persistent and retention comparator cohorts, complete lifecycle counters for database mirrors, raw latency histograms, and time-indexed memory/CPU streams remain open. Older runs lack suite duration and certain metadata. A source fingerprint alone cannot restore a historical executable checkout when its commit was unrecorded.
- Accessibility validation includes Chromium keyboard and Lighthouse checks. Assistive-technology and full WCAG 2.2 AA verification are open. Lighthouse lab results do not establish field INP or production Core Web Vitals.
- Schema 2 remains readable. Methodology revision 6 and the changed dependency graph intentionally prevent direct regression claims against incompatible old runs. The Pages manifest exists in the production build, and benchmark artifact promotion is a separate review step. The workflow no longer writes to the branch automatically.

## Reproduce and deploy

```sh
npm ci --ignore-scripts
npm run lint
npm run typecheck
npm test
npm run validate:artifacts
npm run build
npx playwright install chromium
npm run test:browser
npm run benchmark -- --installed --profile quick --samples 3 --no-publish
npm run benchmark -- --installed --profile publication --case comparison/structured/tracernest-logger --no-publish
```

Under an authorized GitHub repository, review the checks and selected artifacts first. Enable GitHub Actions as the Pages source and use a protected Pages deployment environment. Run the separate manual **Deploy approved portal to Pages** workflow after approval. Configure the custom domain and DNS through the authorized ownership process. Benchmark jobs upload results for review. Settings and run evidence remain in the reviewed repo before deployment.
