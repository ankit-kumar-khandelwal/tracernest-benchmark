# TracerNest Benchmarks redesign

The homepage explains the published run in plain language and links each finding to the measured samples. The explorer retains the full workload catalog, archived releases, CSV and JSON downloads, and adapter disclosures. The static methodology, results and installation pages share the same branding and theme preference.

## Design system and components

| Role | Light | Dark |
| --- | --- | --- |
| Canvas | #F8FAFC | #080B12 |
| Card | #FFFFFF | #0D121F |
| Secondary surface | #F1F5F9 | #172132 |
| Border | #D4DFE3 | #334155 |
| Text | #0F172A | #F8FAFC |
| Secondary text | #475569 | #B5C3D5 |
| Link accent | #0F766E | #5EEAD4 |
| TracerNest chart accent | #0D9488 | #14B8A6 |
| Success | #166534 | #86EFAC |
| Warning | #854D0E | #FCD34D |
| Error | #9F1239 | #FDA4AF |

The system UI font stack uses Segoe UI, Roboto or the platform equivalent. Numeric highlights use the system monospace stack with tabular numerals. The official product site provides a transparent SVG used in both themes and the social image in `public/brand/`. The logo also serves as the favicon. The shared theme script applies the saved preference before the first paint, and System tracks OS changes.

The React entry point owns report loading and explorer state. Findings, pair verdict, metric explanations, the run picker and feature evidence live in separate modules. Historical analysis, feature comparisons and sample charts are split into lazy chunks. Comparison bars start at zero. Archived sample and trend charts include underlying values in a table.

## Evidence and comparison rules

- Read the selected run through the existing versioned schema. The build validates the six archives, recomputes recorded aggregates and writes the SHA-256 manifest. The generated run filter index lists package versions and execution environments so the selector can filter without fetching the full archive for every run.
- Use each metric's published median. Compare synchronous JSON counting sinks with matching scenario, operation count and parameters. Treat installed-package measurements as a separate cohort. Retention and asynchronous delivery paths show their raw measurements with configuration caveats.
- Subtract the baseline median from the selected median to get the signed absolute difference. Divide by the absolute baseline and multiply by 100 for percentage change. A zero baseline leaves that percentage unavailable. The portal labels differences of at most 2% comparable as an explicitly chosen practical tolerance. The threshold is descriptive.
- Green performance indicators require a favorable verdict from matching published measurements. The homepage highlights peak logging speed, verified bounded retention and zero direct runtime dependencies when recorded for TracerNest. Logger rankings and package comparisons are available in the comparison explorer. Version-specific product claims reference publisher packages and documentation. Unreviewed capabilities are labeled unverified.
- Historical trend and change displays require a matching methodology, engine fingerprint, profile, settings, environment, comparator versions and workload parameters. The selected publication run has no compatible baseline in the current archive.

## Files and local development

- UI: `src/main.tsx`, `src/styles.css`, `src/analysis.mts`, `src/observations.tsx`, `src/history-analysis.tsx`.
- New modules: `src/findings.tsx`, `src/verdict.mts`, `src/pair-verdict.tsx`, `src/metric-guide.tsx`, `src/run-picker.tsx`, `src/features.tsx`, `src/feature-evidence.mts`.
- Static pages and assets: `index.html`, `public/install.html`, `public/results.html`, `public/methodology.html`, `public/research.css`, `public/theme.css`, `public/theme.js`, `public/brand/`. Existing canonical URLs, robots and sitemap are retained. Static result tables and dataset metadata remain crawlable.
- Build and QA: `benchmark/artifacts.mts`, `package.json`, `.gitignore`, feature and verdict unit tests, Playwright configuration and specs under `qa/`. Dependency additions and removals total zero.

Use Node 24, run `npm ci` and start `npm run dev`. Run `npm run typecheck`, `npm run lint`, `npm test`, `npm run validate:artifacts`, `npm run build` and `npm run test:browser` before release. The static build emits `dist/` and uses relative URLs. Chromium exercises it under the GitHub Pages repository subpath.

## Reference captures

[Before desktop](https://github.com/ankit-kumar-khandelwal/tracernest-benchmark/blob/a7c98810ffedffb0db86f55c0dcbd7127c9da205/docs/screenshots/portal-1440.png) · [Light desktop](screenshots/overview-1440.png) · [Dark desktop](screenshots/dark-1440.png) · [Tablet](screenshots/overview-768.png) · [Light mobile](screenshots/overview-390.png) · [Dark mobile](screenshots/dark-390.png)

See [requirements status](REQUIREMENTS_STATUS.md) for validation and remaining limitations.

## Header and first load

The portal header uses a compact brand lockup, direct desktop links to Overview, Compare, History and Methodology, and a separate group for the Light, Dark and System icon switch and JSON download. The methodology, published results and installation pages use the same header styles, with a mobile navigation menu. The shared SVG sprite contains Feather glyphs from React Icons 5.5.0 and the adjacent file records their license. On mobile, benchmark navigation and the download are available from the drawer.

The homepage displays a theme-aware progress indicator while the application and initial report load. It honors reduced-motion preferences and offers a reload link if the application script fails. The published summary and static navigation remain available when JavaScript is disabled.

[Startup loader](screenshots/startup-loader.png)

The sidebar uses separate rows for search and scrolling navigation. A shared footer links to benchmarks, evidence and project resources on every page. The methodology page organizes the existing research material into a reading guide, measurement cards, reproduction instructions and limitations.
