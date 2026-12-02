# TracerNest Benchmark Portal — GitHub deployment

## 1. Prepare the repository

Place `benchmark-release.yml` in `.github/workflows/`. Keep the existing `ci.yml`, `benchmark.yml` and `pages.yml`. Commit the source, lockfile, `.node-version`, benchmark code, and existing `public/benchmarks` archive. Exclude credentials, local databases, `node_modules`, `dist` and `.benchmark-tmp`.

Create an empty GitHub repository if needed, then initialize Git (only if not already initialized):

```bash
git init -b main
git add .
git commit -m "Initial benchmark portal"
git remote add origin <YOUR_REPOSITORY_URL>
git push -u origin main
```

Review staged files for secrets before committing. For an existing repository, use its existing remote and default branch instead.

## 2. Configure GitHub Pages

- Settings → Pages → Build and deployment → Source: GitHub Actions.
- Settings → Environments → `github-pages`: allow the default branch; optionally require deployment approval.
- Ensure Actions policy allows the release job's `contents: write` permission and bot pushes. Do not disable branch protection simply to allow automation. If direct pushes are prohibited, promote validated reports through a reviewed PR and run the manual Pages workflow instead.
- Run the existing **Deploy approved portal to Pages** workflow for the initial deployment.
- Optional custom domain: `tracernest.online`. Verify domain ownership and configure DNS using GitHub's Pages instructions; enable HTTPS after verification.

## 3. Publish a new benchmark version

The release workflow triggers on changes to `package.json` or `package-lock.json`, or manual dispatch. Only the default branch runs benchmarks. It compares the exact stable dependency version against `public/benchmarks/latest.json`. Both upgrades and downgrades (any version different from the latest published report) trigger a benchmark, report publish, and Pages deployment. Equal versions are skipped; prereleases and version ranges are rejected. A missing latest report triggers an initial benchmark, subject to archive validation.

```bash
npm install --save-exact tracernest-logger@<NEW_VERSION> --ignore-scripts
npm run lint
npm run typecheck
npm test
git add package.json package-lock.json
git commit -m "chore: upgrade TracerNest benchmark dependency"
git push
```

Replace `<NEW_VERSION>` with an actual published stable version. Commit both manifest and lockfile. The last inspected manifest pinned 2.0.1 while the latest report was 2.0.2; check and reconcile this before the next release.

## 4. Automated execution

The workflow checks out the default branch, detects version changes (upgrades or downgrades) numerically, installs locked dependencies, validates the source and existing reports, starts disposable database services, runs the Publication profile with ten samples and 250 ms cooldown, validates the new report, and builds the portal. Raw records and validated reports are uploaded as Actions artifacts. A separate write-enabled job rejects a changed source commit, downloads the validated archive, rebuilds, commits reports and pushes them before deploying to Pages. Benchmark or validation failure prevents promotion. Database services are cleaned up even on failure.

The benchmark job uses Ubuntu 24.04, the repository's `.node-version`, and a 355-minute timeout. `--installed` avoids replacing locked dependencies but omits registry tarball sizes. The Publication profile may be expensive and is not guaranteed to finish within the timeout. Monitor runner usage and storage readiness.

## 5. Structured results

| Path under public/benchmarks | Purpose |
| --- | --- |
| latest.json | Latest validated report, samples, metrics and settings |
| history.json | Historical run index |
| runs/{id}.json | Immutable run archive |
| versions/{version}.json | Version-specific index |
| comparison.json | Baseline and logger comparisons |
| regression.json | Compatible historical regression results |
| environment.json | Runner environment and provenance |
| summary.md | Human-readable summary |

The existing build generates an integrity manifest. Never hand-edit measured results. Preserve raw observations, source fingerprints, package versions, runner details and run URLs. Distinguish measured, skipped, unsupported and failed cases. Compare only compatible workloads and environments; different sinks and hosted runner hardware can invalidate direct comparisons.

## 6. Workflow responsibilities

| Workflow | Responsibility |
| --- | --- |
| ci.yml | Source and browser validation |
| benchmark.yml | Scheduled/manual diagnostic artifacts; no automatic promotion |
| pages.yml | Manual deployment of committed reports |
| benchmark-release.yml | Version-change-triggered benchmark, report commit and Pages deployment |

The release and manual Pages workflows share a concurrency group. GitHub can replace pending runs; the release checks the latest default-branch source on checkout. Avoid concurrent manual report promotions. Bot pushes made using GITHUB_TOKEN normally do not trigger other push workflows.

## 7. Recovery and acceptance

- Benchmark failure: inspect logs and raw artifacts; rerun the entire release workflow via manual dispatch after correcting the cause.
- Source changed during benchmark: the publish job fails safely; dispatch again against the latest default branch.
- Push rejected: review branch policy and promote via a reviewed PR if necessary.
- Pages failure after report commit: run the existing manual Pages workflow. The release version check will otherwise skip the already committed version.
- Equal version but a new methodology is needed: use the existing manual benchmark workflow and review/promote its artifacts explicitly.
- Verify the latest version, Publication profile, ten samples per measured workload, historical archive, validation, deployment status, JSON downloads and responsive layout.

## 8. Limitations

This workflow was prepared from the previously inspected workspace source, not executed on GitHub. The local connector was unavailable for final verification. Stable exact versions only are supported. Automatic report commits require compatible permissions; environment approval gates Pages deployment, not the earlier report commit. The first full Publication run must establish actual runtime and runner compatibility. Scheduled diagnostics do not automatically publish new npm releases: update the benchmark repository dependency to trigger this workflow.
