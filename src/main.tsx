import { lazy, Suspense, useEffect, useId, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { parseHistory, parseRegression, parseReport, type RegressionArtifact } from '../benchmark/schema.mts';
import { describe } from '../benchmark/statistics.mts';
import { metricUnit } from '../benchmark/units.mts';
import { comparisonDisclosure } from './disclosure.mts';
import { samplesCsv, saveExport } from './exports.mts';
import { categories } from '../benchmark/catalog.mts';
import type { Report, Result, RunReference, Status } from '../benchmark/model.mts';
import { compareToBaseline, date, direction, humanize, metricLabel, number, rank, short, sinkName, statusLabels, targetName, tracer, value } from './analysis.mts';
import { SiteFooter } from './site-footer';
import { Findings } from './findings';
import { verdict } from './verdict.mts';
import { PairVerdict } from './pair-verdict';
import { RunPicker } from './run-picker';
import { MetricGuide } from './metric-guide';
import './styles.css';

const base = import.meta.env.BASE_URL;
const reports = base + 'benchmarks/';
const HistoryAnalysis = lazy(() => import('./history-analysis'));
const Features = lazy(() => import('./features'));
const Observations = lazy(() => import('./observations'));
const sections: Record<string, string> = { tracernest: 'TracerNest suite', ...categories, comparison: 'Logger comparison',
  latency: 'Latency distribution', regression: 'Version regression' };

const columns: Record<string, string[]> = {
  tracernest: ['operationsPerSecond', 'latencyMeanMs', 'latencyP95Ms', 'postGcHeapBytes', 'normalizedCpuPercent', 'elapsedMs'],
  http: ['operationsPerSecond', 'latencyMeanMs', 'latencyP95Ms', 'unexpectedErrorRate'],
  latency: ['latencyMeanMs', 'latencyP50Ms', 'latencyP90Ms', 'latencyP95Ms', 'latencyP99Ms', 'latencyP999Ms', 'latencyMaxMs'],
  memory: ['startHeapBytes', 'observedPeakHeapBytes', 'postGcHeapBytes', 'postGcRssBytes'],
  cpu: ['userCpuMs', 'systemCpuMs', 'normalizedCpuPercent'],
  eventLoop: ['eventLoopMeanMs', 'eventLoopP95Ms', 'eventLoopP99Ms', 'eventLoopMaxMs', 'eventLoopUtilization'],
  retention: ['retainedCount', 'heapAtCapacityBytes', 'heapAtMidpointBytes', 'postGcHeapBytes', 'steadyOpsPerSecond'],
  footprint: ['compressedBytes', 'unpackedBytes', 'directDependencies', 'resolvedProductionDependencies', 'coldImportMs'],
  startup: ['readyMs', 'initMs', 'storeInitMs', 'shutdownMs'],
  load: ['operationsPerSecond', 'latencyP95Ms', 'unexpectedErrorRate', 'sloExceeded'],
  stress: ['operationsPerSecond', 'latencyP95Ms', 'unexpectedErrorRate', 'sloExceeded'],
  endurance: ['operationsPerSecond', 'minimumWindowOps', 'maximumWindowOps', 'postGcHeapBytes'],
  comparison: ['operationsPerSecond', 'elapsedMs', 'normalizedCpuPercent', 'postGcHeapBytes'],
  storage: ['operationsPerSecond', 'elapsedMs', 'databaseBytesAfter', 'peakPendingQueries'],
  dashboard: ['operationsPerSecond', 'latencyMeanMs', 'latencyP95Ms', 'unexpectedErrorRate'],
};

type ComparisonMode = 'structured' | 'plain' | 'capabilities';
const modes: { id: ComparisonMode; label: string }[] = [
  { id: 'structured', label: 'Structured logs' }, { id: 'plain', label: 'Plain logs' }, { id: 'capabilities', label: 'Capability coverage' },
];
const sectionIcons: Record<string, string> = {
  tracernest: 'layers', comparison: 'bar-chart-2', http: 'repeat', logging: 'list', memory: 'box', cpu: 'cpu', retention: 'archive',
  eventLoop: 'refresh-cw', encryption: 'lock', redaction: 'eye-off', storage: 'database', dashboard: 'layout', startup: 'play',
  load: 'trending-up', stress: 'zap', endurance: 'clock', fault: 'tool', security: 'shield', footprint: 'package',
  latency: 'activity', regression: 'clock',
};
function Icon({name, size = 18}: {name: string; size?: number}) {
  return <svg className="ui-icon" width={size} height={size} aria-hidden="true"><use href={base + 'brand/ui-icons.svg#' + name} /></svg>;
}

const themeOptions = [
  { value: 'light', label: 'Light theme', icon: 'sun' },
  { value: 'dark', label: 'Dark theme', icon: 'moon' },
  { value: 'system', label: 'System theme', icon: 'monitor' },
];

const view = new URLSearchParams(window.location.search).get('view');
const initialSection = view === 'comparison' || view === 'regression' ? view : 'tracernest';
const navGroups: { title: string; keys: string[] }[] = [
  { title: 'TracerNest core', keys: ['tracernest', 'logging', 'http', 'latency', 'memory', 'cpu', 'retention'] },
  { title: 'Observability & storage', keys: ['eventLoop', 'encryption', 'redaction', 'storage', 'dashboard', 'startup'] },
  { title: 'Load, stress & security', keys: ['load', 'stress', 'endurance', 'fault', 'security', 'footprint'] },
  { title: 'Comparisons & evidence', keys: ['comparison', 'regression'] },
];

function SectionNavigation({ active, choose, methodology, counts }: {
  active: string; choose: (key: string) => void; methodology?: () => void; counts?: Record<string, number>;
}) {
  const [navFilter, setNavFilter] = useState('');
  const filterId = useId();
  const q = navFilter.trim().toLowerCase();
  const link = (key: string) => <li key={key}><button type="button" className={'side-link' + (active === key ? ' current' : '')}
    aria-current={active === key ? 'true' : undefined} aria-label={sections[key]} onClick={() => choose(key)}>
    <span className="side-icon" aria-hidden="true"><Icon name={sectionIcons[key] ?? 'activity'} size={16} /></span>
    <span className="side-text">{sections[key]}</span>
    {counts && counts[key] > 0 && <span className="side-count" aria-hidden="true">{counts[key]}</span>}
  </button></li>;

  return <nav className="section-nav" aria-label="Benchmark sections">
    <div className="nav-search">
      <label className="sr-only" htmlFor={filterId}>Filter benchmark categories</label>
      <input id={filterId} type="search" placeholder="Filter categories…" value={navFilter} onChange={event => setNavFilter(event.target.value)} />
    </div>
    <div className="nav-scroll">
    {!q && <section><h2>Overview</h2><ul>{[['#overview','Results at a glance'],['#advantages','TracerNest advantages']].map(([url,label]) => <li key={url}><a className="side-link" href={url} onClick={methodology}>{label}</a></li>)}</ul></section>}
    {navGroups.map(group => {
      const visibleKeys = group.keys.filter(key => sections[key] && (!q || sections[key].toLowerCase().includes(q) || key.toLowerCase().includes(q)));
      const showMethodology = group.title === 'Comparisons & evidence' && (!q || 'methodology'.includes(q));
      const showFeatures = group.title === 'Comparisons & evidence' && (!q || 'feature comparison'.includes(q));
      if (!visibleKeys.length && !showMethodology && !showFeatures) return null;
      return <section key={group.title}>
        <h2>{group.title}</h2>
        <ul>
          {visibleKeys.map(link)}
          {showFeatures &&
            <li><button type="button" className="side-link" onClick={() => choose('features')}><span className="side-icon"><Icon name="layout" size={16} /></span>Feature comparison</button></li>}
          {showMethodology && <li>
            <a className="side-link" href={base + 'methodology.html'} onClick={methodology}>
              <span className="side-icon" aria-hidden="true"><Icon name="book-open" size={16} /></span>
              <span className="side-text">Methodology</span>
            </a>
          </li>}
        </ul>
      </section>;
    })}
    </div>
  </nav>;
}

async function load<T>(file: string, signal: AbortSignal): Promise<T | null> {
  const response = await fetch(reports + file, { signal });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error('Could not load ' + file + ' (HTTP ' + response.status + ').');
  return response.json() as Promise<T>;
}

function StatusBadge({ status }: { status: Status }) {
  return <span className={'badge ' + status}>{statusLabels[status]}</span>;
}

function CapabilityMatrix({ rows, select }: { rows: Result[]; select: (row: Result) => void }) {
  const targets = [...new Set(rows.map(row => row.target))];
  const features = [...new Set(rows.map(row => row.workload))];
  const index = new Map(rows.map(row => [row.target + '/' + row.workload, row]));
  if (!targets.length) return null;
  return <div className="table-scroll"><table aria-label="Recorded capability coverage">
    <caption>Coverage of configured adapters in this run</caption>
    <thead><tr><th scope="col">Logger</th>{features.map(feature => <th key={feature} scope="col">{humanize(feature)}</th>)}</tr></thead>
    <tbody>{targets.map(target => <tr key={target}><th scope="row">{targetName(target)}</th>{features.map(feature => {
      const row = index.get(target + '/' + feature);
      return <td key={feature}>{row ? <button type="button" className="row-link" onClick={() => select(row)}>
        <StatusBadge status={row.status} />
      </button> : '—'}</td>;
    })}</tr>)}</tbody>
  </table></div>;
}

function ThroughputChart({ rows, metric, open, selected, byTarget = true }: {
  rows: Result[]; metric: string; open: (row: Result) => void; selected?: string; byTarget?: boolean;
}) {
  const [showAll, setShowAll] = useState(false);
  const ranked = rank(rows, metric);
  if (!ranked.length) return <p className="empty">This run has no measured values for this view.</p>;
  const limit = byTarget ? 6 : 8;
  const shown = showAll ? ranked : ranked.slice(0, limit);
  const featured = byTarget ? ranked.find(row => row.target === tracer) : undefined;
  if (!showAll && featured && !shown.includes(featured)) shown.push(featured);
  const max = Math.max(...ranked.map(row => row.metrics![metric].median));
  const itemNoun = byTarget ? 'measured loggers' : 'measured workloads';
  return <div className="chart-wrap">
    <div className="chart" aria-label={metricLabel(metric) + ' chart'}>
      {shown.map(row => {
        const position = ranked.indexOf(row) + 1;
        const measured = row.metrics![metric].median;
        const label = byTarget ? targetName(row.target) : humanize(row.workload) + (row.target && row.target !== tracer ? ' · ' + targetName(row.target) : '');
        return <button key={row.id} type="button"
          className={'bar-row' + (row.target === tracer ? ' featured' : '') + (selected === row.id ? ' selected-bar' : '')}
          onClick={() => open(row)} title={'Open sample details · #' + position + ' ' + label + ' · ' + value(metric, measured) + ' · ' + (row.samples?.length ?? 0) + ' samples'}>
          <span className="bar-label">{label}</span>
          <span className="bar-track"><span style={{ width: (max > 0 ? measured / max * 100 : 0) + '%' }} /></span>
          <strong>{value(metric, measured, true)}</strong>
        </button>;
      })}
      <div className="chart-scale" aria-hidden="true"><span>0</span><span>{value(metric, max / 2, true)}</span><span>{value(metric, max, true)}</span></div>
    </div>
    {ranked.length > limit && <div className="chart-actions">
      <button type="button" className="subtle-button" onClick={() => setShowAll(prev => !prev)}>
        {showAll ? 'Show top ' + limit : 'Show all ' + ranked.length + ' ' + itemNoun}
      </button>
    </div>}
  </div>;
}

function SectionAnalytics({ rows, scopedCount, metrics, metric, onMetric, open, selected }: {
  rows: Result[]; scopedCount: number; metrics: string[]; metric: string;
  onMetric: (key: string) => void; open: (row: Result) => void; selected?: string;
}) {
  const available = metrics.filter(key => rows.some(row => row.status === 'passed' && Number.isFinite(row.metrics?.[key]?.median)));
  if (!available.length) return null;
  const activeMetric = available.includes(metric) ? metric : available[0];
  const ranked = rank(rows, activeMetric);
  if (!ranked.length) return null;
  const best = ranked[0];
  const values = ranked.map(row => row.metrics![activeMetric].median);
  const low = Math.min(...values);
  const high = Math.max(...values);
  return <div className="section-analytics" aria-label="Section analytics and chart">
    <div className="analytics-strip">
      <div><span>Measured in view</span><strong>{ranked.length}<small> / {scopedCount}</small></strong><p>Workloads with {metricLabel(activeMetric).toLowerCase()}</p></div>
      <div><span>First in sorted view</span><strong>{value(activeMetric, best.metrics![activeMetric].median, true)}</strong><p>{humanize(best.workload)}</p></div>
      <div><span>Observed range</span><strong>{value(activeMetric, low, true)}</strong><p>up to {value(activeMetric, high, true)}</p></div>
    </div>
    <section className="chart-panel" aria-labelledby="section-chart-title">
      <div className="chart-heading">
        <div><h3 id="section-chart-title">{metricLabel(activeMetric)}</h3>
          <p>Median across samples · {direction(activeMetric) === 'lower' ? 'Lower is better' : direction(activeMetric) === 'higher' ? 'Higher is better' : 'Measured distribution'}</p></div>
        {available.length > 1 && <label className="control"><span className="sr-only">Chart metric</span>
          <select value={activeMetric} onChange={event => onMetric(event.target.value)}>
            {available.map(key => <option key={key} value={key}>{metricLabel(key)}</option>)}
          </select></label>}
      </div>
      <MetricGuide metric={activeMetric} /><ThroughputChart rows={rows} metric={activeMetric} open={open} selected={selected} byTarget={false} />
    </section>
  </div>;
}

function Samples({ row, close }: { row: Result; close: () => void }) {
  const disclosure = comparisonDisclosure(row);
  const samples = row.samples ?? [];
  const sampleMetric = row.metrics?.latencyP95Ms ? 'latencyP95Ms' : 'operationsPerSecond';
  return <details className="sample-panel" open>
    <summary>{targetName(row.target)} · {humanize(row.workload)} sample details</summary>
    <div className="sample-body">
      <div className="sample-meta"><StatusBadge status={row.status} />
        <span>{row.samples?.length ?? 0} measured samples</span><button type="button" className="subtle-button" onClick={close}>Clear selection</button>
        {row.status === 'passed' && samples.length < 10 && <span className="badge skipped">Preliminary</span>}
      </div>
      {row.reason && <p>{row.reason}</p>}
      {row.parameters && <dl className="parameters">{Object.entries(row.parameters).map(([key, val]) =>
        <div key={key}><dt>{humanize(key)}</dt><dd>{typeof val === 'number' ? number.format(val) : String(val)}</dd></div>)}</dl>}
      {disclosure && <dl className="disclosure">{Object.entries(disclosure).map(([key, text]) =>
        <div key={key}><dt>{key}</dt><dd>{text}</dd></div>)}</dl>}
      {row.target === tracer && row.category === 'retention' && (() => {
        const cap = Number(row.parameters?.cap);
        const retained = row.metrics?.retainedCount?.median;
        const processed = row.status === 'passed' ? row.metrics?.operations?.median : undefined;
        const evicted = processed !== undefined && retained !== undefined ? Math.max(0, processed - retained) : undefined;
        return <div className="retention-summary" role="region" aria-label="TracerNest retention lifecycle">
          <div><span>Configured capacity</span><strong>{Number.isFinite(cap) ? number.format(cap) : 'Not Recorded'}</strong></div>
          <div><span>Records processed</span><strong>{processed !== undefined ? number.format(processed) : 'Not Recorded'}</strong></div>
          <div><span>Records retained</span><strong>{retained === undefined ? 'Not Recorded' : number.format(retained)}</strong></div>
          <div><span>Records evicted (derived)</span><strong>{evicted === undefined ? 'Not Recorded' : number.format(evicted)}</strong></div>
          <div><span>Persistence</span><strong>Disabled (in-memory)</strong></div><div><span>Records discarded before retention</span><strong>Not Recorded</strong></div>
        </div>;
      })()}
      {!!samples.length && <details className="raw-iterations"><summary>Individual measurements</summary>
        <div className="table-scroll"><table><thead><tr><th>Sample</th>{Object.keys(samples[0]).map(key => <th key={key}>{metricLabel(key)}</th>)}</tr></thead>
          <tbody>{samples.map((sample, index) => <tr key={index}><th scope="row">{index + 1}</th>
            {Object.keys(samples[0]).map(key => <td key={key}>{value(key, sample[key])}</td>)}</tr>)}</tbody></table></div>
      </details>}
      {row.status === 'passed' && samples.length > 1 && <Suspense fallback={<p role="status">Loading sample chart…</p>}>
        <Observations title="Measured sample variation" metric={sampleMetric} xLabel="Sample number"
          points={samples.map((sample, index) => ({ label: String(index + 1), x: index + 1, y: sample[sampleMetric] }))} />
      </Suspense>}
      {row.metrics && <div className="table-scroll"><table>
        <thead><tr><th>Metric</th><th>Median</th><th>Mean</th><th>Minimum</th><th>Maximum</th><th>Std. deviation</th><th>Variance (unit²)</th><th>CV</th></tr></thead>
        <tbody>{Object.entries(row.metrics).map(([key, val]) => {
          const observations = samples.map(sample => sample[key]).filter(Number.isFinite);
          if (!observations.length) return null;
          const stats = describe(observations);
          return <tr key={key}><th scope="row">{metricLabel(key)}<small>{observations.length} observations</small></th>
            <td>{value(key, val.median)}</td><td>{value(key, stats.mean)}</td><td>{value(key, val.min)}</td><td>{value(key, val.max)}</td>
            <td>{value(key, val.standardDeviation)}</td><td>{number.format(stats.variance)} {metricUnit(key)}²</td>
            <td>{stats.coefficientOfVariation === undefined ? '—' : number.format(stats.coefficientOfVariation * 100) + '%'}</td></tr>;
        })}</tbody>
      </table></div>}
    </div>
  </details>;
}

function ResultsTable({ rows, metrics, all, versions, ranked, sort, reverse, onSort, onSelect, selected }: {
  rows: Result[]; metrics: string[]; all: Map<string, Result>; versions: Report['versions']; ranked: boolean;
  sort: string; reverse: boolean; onSort: (metric: string) => void; onSelect: (row: Result) => void; selected?: string;
}) {
  const order = rank(rows, sort);
  if (reverse) order.reverse();
  const display = sort ? [...order, ...rows.filter(row => !order.includes(row))] : rows;
  const bestByMetric = new Map<string, string>();
  if (ranked) {
    for (const metric of metrics) {
      const top = rank(rows, metric)[0];
      if (top) bestByMetric.set(metric, top.id);
    }
  }
  return <div className="table-scroll" tabIndex={0} role="region" aria-label="Scrollable benchmark results"><table aria-label="Benchmark results">
    <thead><tr><th scope="col">{ranked ? 'Logger' : 'Workload / target'}</th><th scope="col">Status</th>
      {metrics.map(metric => {
        const isSorted = sort === metric;
        const dir = isSorted ? ((direction(metric) === 'lower') !== reverse ? 'ascending' : 'descending') : undefined;
        return <th key={metric} scope="col" aria-sort={dir}>
          <button type="button" className="sort-button" aria-pressed={isSorted} onClick={() => onSort(metric)}>
            {metricLabel(metric)}<span className="sort-arrow" aria-hidden="true">{isSorted ? (dir === 'ascending' ? ' ↑' : ' ↓') : ' ↕'}</span>
          </button>
          <small>{direction(metric) ? humanize(direction(metric)!) + ' is better' : 'Median across samples'}</small>
        </th>;
      })}
      <th scope="col">{ranked ? 'Sink & retention' : 'Matched baseline'}</th>
    </tr></thead>
    <tbody>{display.map(row => {
      const baseline = row.baseline ? all.get(row.baseline) : undefined;
      return <tr key={row.id} className={selected === row.id ? 'selected-row' : ''}>
        <th scope="row"><button className="row-link" onClick={() => onSelect(row)}>{ranked ? targetName(row.target) : humanize(row.workload)}</button>
          <small>{!ranked && targetName(row.target)} {row.target && versions[row.target] && 'v' + versions[row.target]}</small>
        </th><td><StatusBadge status={row.status} />{row.samples && <small>{row.samples.length} samples{row.samples.length < 10 && ' · Preliminary'}</small>}
          {row.reason && <small className="reason">{row.reason}</small>}</td>
        {metrics.map(metric => {
          const v = row.status === 'passed' ? row.metrics?.[metric]?.median : undefined;
          const paired = baseline && compareToBaseline(row, baseline, metric);
          const threshold = metric === 'sloExceeded' ? row.metrics?.[metric]?.max : undefined;
          const others = rows.filter(other => other !== row && other.status === 'passed');
          const isBest = ranked && bestByMetric.get(metric) === row.id && others.length > 0 &&
            others.every(other => verdict(row, other, metric).state === 'leads');
          return <td key={metric}><span className={isBest ? 'best-value' : undefined}>
            {threshold === undefined ? value(metric, v) : threshold ? 'Exceeded' : 'Within limits'}
          </span>
            {isBest && <small className="positive">Top ranked in view</small>}
            {paired && <small className={paired.outcome === 'Favorable' ? 'positive' : paired.outcome === 'Trade-off' ? 'caution' : ''}>
              {metric === 'operationsPerSecond' && paired.relative !== undefined
                ? (paired.relative > 0 ? '+' : '') + number.format(paired.relative) + '%'
                : (paired.delta > 0 ? '+' : '') + value(metric, paired.delta)} vs baseline · {paired.outcome}
            </small>}
          </td>;
        })}
        <td>{ranked ? <>{sinkName(row.target)}<small>{row.target === tracer ? 'Retains records in memory' : 'Discards output'}</small></> : baseline ? targetName(baseline.target) : '—'}</td>
      </tr>;
    })}</tbody>
  </table></div>;
}

function Dashboard() {
  const drawer = useRef<HTMLDialogElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [data, setData] = useState<{ latest: Report | null; history: RunReference[]; regression: RegressionArtifact | null }>();
  const [archive, setArchive] = useState<Report>();
  const [section, setSection] = useState(initialSection);
  const [mode, setMode] = useState<ComparisonMode>('structured');
  const [metric, setMetric] = useState('operationsPerSecond');
  const [sectionMetric, setSectionMetric] = useState('operationsPerSecond');
  const [run, setRun] = useState('');
  const [status, setStatus] = useState('all');
  const [librarySet, setLibrarySet] = useState<string[]>([]);
  const [advanced, setAdvanced] = useState(initialSection !== 'tracernest');
  const [targetFilter, setTargetFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('');
  const [reverse, setReverse] = useState(false);
  const [selected, setSelected] = useState<Result>();
  const [error, setError] = useState('');
  useEffect(() => {
    const mobile = window.matchMedia('(max-width: 900px)');
    const closeOnDesktop = () => {
      if (!mobile.matches) drawer.current?.close();
    };
    mobile.addEventListener('change', closeOnDesktop);
    return () => mobile.removeEventListener('change', closeOnDesktop);
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    Promise.all([load<unknown>('latest.json', signal).then(raw => raw === null ? null : parseReport(raw)),
      load<unknown>('history.json', signal).then(raw => raw === null ? [] : parseHistory(raw)),
      load<unknown>('regression.json', signal).then(raw => raw === null ? null : parseRegression(raw)).catch(() => null)])
      .then(([latest, history, regression]) => {
        if (signal.aborted) return;
        setData({ latest, history, regression });
        if (initialSection === 'tracernest' && latest && !latest.results.some(row => row.target === tracer && row.status === 'passed')) {
          const measured = latest.results.find(row => row.status === 'passed' && sections[row.category]);
          if (measured) setSection(measured.category);
        }
      })
      .catch((problem: Error) => { if (!signal.aborted) setError(problem.message); });
    return () => controller.abort();
  }, []);
  useEffect(() => {
    if (!data?.latest || !['#section-heading', '#overview'].includes(window.location.hash)) return;
    const frame = requestAnimationFrame(() => document.querySelector(window.location.hash)?.scrollIntoView());
    return () => cancelAnimationFrame(frame);
  }, [data?.latest]);
  const reference = data?.history.find(row => row.id === run);
  useEffect(() => {
    if (!reference) return;
    const controller = new AbortController();
    load<unknown>(reference.path, controller.signal).then(raw => {
      if (controller.signal.aborted) return;
      const report = raw === null ? null : parseReport(raw);
      if (!report || report.id !== reference.id) setError('The selected run is missing.');
      else setArchive(report);
    }).catch((problem: Error) => { if (!controller.signal.aborted) setError(problem.message); });
    return () => controller.abort();
  }, [reference]);
  const report = run ? archive?.id === run ? archive : undefined : data?.latest;
  const comparison = section === 'comparison';
  const ranked = comparison && mode !== 'capabilities';
  const metrics = comparison && !ranked ? [] : columns[section] ?? ['operationsPerSecond', 'elapsedMs'];
  const all = new Map(report?.results.map(result => [result.id, result]));
  const scoped = report?.results.filter(row => {
    if (section === 'tracernest') return row.target === tracer;
    if (section === 'latency') return row.metrics?.latencyP95Ms !== undefined;
    if (section === 'eventLoop') return row.metrics?.eventLoopP95Ms !== undefined || row.category === section;
    if (section === 'cpu') return row.metrics?.userCpuMs !== undefined || row.category === section;
    if (section === 'memory') return ['memory', 'logging', 'retention', 'endurance'].includes(row.category) && row.metrics?.postGcHeapBytes !== undefined;
    if (comparison) return row.category === 'comparison' && (ranked ? row.workload === mode : !['plain', 'structured'].includes(row.workload));
    return row.category === section;
  }) ?? [];
  const availableTargets = [...new Set(scoped.map(row => row.target).filter((item): item is string => Boolean(item)))]
    .sort((a, b) => targetName(a).localeCompare(targetName(b)));
  const filtered = scoped.filter(row => (status === 'all' || row.status === status) &&
    (targetFilter === 'all' || row.target === targetFilter) && (!ranked || !librarySet.length || librarySet.includes(row.target ?? '')) &&
    (targetName(row.target) + ' ' + humanize(row.workload) + ' ' + row.workload).toLowerCase().includes(query.toLowerCase().trim()));
  const hasFilters = librarySet.length > 0 || status !== 'all' || targetFilter !== 'all' || query.trim() !== '';
  const leaders = ranked ? rank(filtered, metric) : [];
  const topLeader = leaders[0];
  const ownIndex = leaders.findIndex(row => row.target === tracer);
  const own = ownIndex >= 0 ? leaders[ownIndex] : undefined;
  const env = report?.environment;
  const regression = data?.regression?.runId === report?.id ? data?.regression : undefined;
  const count = (caseStatus: Status) => report?.results.filter(row => row.status === caseStatus).length ?? 0;
  const sectionCounts: Record<string, number> = {};
  if (report) {
    for (const key of Object.keys(sections)) {
      if (key === 'tracernest') sectionCounts[key] = report.results.filter(row => row.target === tracer).length;
      else if (key === 'latency') sectionCounts[key] = report.results.filter(row => row.metrics?.latencyP95Ms !== undefined).length;
      else if (key === 'eventLoop') sectionCounts[key] = report.results.filter(row => row.metrics?.eventLoopP95Ms !== undefined || row.category === key).length;
      else if (key === 'cpu') sectionCounts[key] = report.results.filter(row => row.metrics?.userCpuMs !== undefined || row.category === key).length;
      else if (key === 'memory') sectionCounts[key] = report.results.filter(row => ['memory', 'logging', 'retention', 'endurance'].includes(row.category) && row.metrics?.postGcHeapBytes !== undefined).length;
      else if (key === 'regression') sectionCounts[key] = data?.regression?.results.length ?? 0;
      else sectionCounts[key] = report.results.filter(row => row.category === key).length;
    }
  }
  const tracerResults = report?.results.filter(row => row.target === tracer) ?? [];
  const tracerPassed = tracerResults.filter(row => row.status === 'passed');
  const peakLogging = rank(tracerPassed.filter(row => row.category === 'logging'), 'operationsPerSecond')[0];
  const retentionSteady = rank(tracerPassed.filter(row => row.category === 'retention' && row.parameters?.cap === 5000), 'steadyOpsPerSecond')[0];
  const fastestHttp = rank(tracerPassed.filter(row => row.category === 'http'), 'latencyMeanMs')[0];
  const coldImport = rank(tracerPassed.filter(row => row.metrics?.coldImportMs !== undefined), 'coldImportMs')[0];
  const tracerCategoryStats = Object.keys(categories).filter(cat => cat !== 'comparison').map(cat => {
    const inCat = tracerResults.filter(row => row.category === cat);
    const passed = inCat.filter(row => row.status === 'passed').length;
    return { cat, label: sections[cat] ?? humanize(cat), total: inCat.length, passed };
  }).filter(item => item.total > 0);
  const testedLoggers = new Set(report?.results.filter(row => row.status === 'passed' &&
    (row.category === 'comparison' || row.target === tracer)).map(row => row.target));
  const reset = () => { setLibrarySet([]); setStatus('all'); setTargetFilter('all'); setQuery(''); setSort(''); setReverse(false); setSelected(undefined); };
  const chooseSection = (key: string) => {
    setAdvanced(true);
    setSection(key === 'features' ? 'comparison' : key);
    reset();
    drawer.current?.close();
    requestAnimationFrame(() => {
      const heading = document.getElementById(key === 'features' ? 'comparison-features' : 'section-heading') ?? document.getElementById('benchmark-results');
      heading?.focus({ preventScroll: true });
      heading?.scrollIntoView({ block: 'start' });
    });
  };
  const select = (row: Result) => {
    setSelected(row);
    requestAnimationFrame(() => {
      const panel = document.getElementById('samples');
      panel?.querySelector('summary')?.focus({ preventScroll: true });
      panel?.scrollIntoView({ block: 'start' });
    });
  };
  const inspect = (row: Result, key: string) => {
    reset();
    setAdvanced(true);
    setSection(row.category);
    if (row.category === 'comparison') {
      setMode(row.workload === 'plain' ? 'plain' : 'structured');
      setMetric(key);
    }
    setSectionMetric(key);
    select(row);
  };
  const sampleCount = report?.settings.iterations;
  const passingRates = section === 'load' ? scoped.filter(row => row.workload.startsWith('constant-') &&
    row.metrics?.sloExceeded?.max === 0).map(row => Number(row.parameters?.rate)).filter(Number.isFinite) : [];
  const seriesMetric = section === 'load' ? 'latencyP95Ms' : 'postGcHeapBytes';
  const series = (section === 'load' || section === 'retention' ? filtered : []).flatMap(row => {
    const measured = row.metrics?.[seriesMetric]?.median;
    const x = section === 'load' ? Number(row.parameters?.rate) : row.operations;
    const included = section === 'load' ? row.workload.startsWith('constant-') : row.parameters?.cap === 5000;
    return included && Number.isFinite(x) && measured !== undefined ? [{ x, y: measured, label: number.format(x) }] : [];
  }).sort((a, b) => a.x - b.x);

  if (!data && !error) return null;

  return <>
    <a className="skip" href="#benchmark-results">Skip to results</a>
    <header className="topbar">
      <div className="topbar-inner">
        <a className="brand" href={base} aria-label="TracerNest Benchmarks home">
          <span className="brand-emblem"><img className="brand-logo" src={base + 'brand/tracernest.svg'} alt="" width="28" height="28" /></span>
          <span className="brand-name"><strong>TracerNest</strong><span>Benchmarks</span></span>
        </a>
        <nav className="topbar-nav" aria-label="Portal links">
          <a href="#overview">Overview</a>
          <button type="button" onClick={() => chooseSection('comparison')}>Compare</button>
          <button type="button" onClick={() => chooseSection('regression')}>History</button>
          <a href={base + 'methodology.html'}>Methodology</a>
        </nav>
        <div className="topbar-tools">
          <div className="theme-switch" role="group" aria-label="Color theme">
            {themeOptions.map(option => <button key={option.value} type="button" data-theme-option={option.value}
              aria-label={option.label} title={option.label} aria-pressed={document.documentElement.dataset.preference === option.value}>
              <Icon name={option.icon} />
            </button>)}
          </div>
          {report && <a className="top-download" href={reports + 'runs/' + report.id + '.json'} download>
            <Icon name="download" size={16} />
            Download JSON
          </a>}
          <button className="hamburger" type="button" aria-label="Open benchmark menu" aria-controls="benchmark-menu"
            aria-expanded={menuOpen} onClick={() => {
              drawer.current?.showModal();
              setMenuOpen(true);
            }}><Icon name="menu" size={21} /></button>
        </div>
      </div>
    </header>
    <dialog ref={drawer} id="benchmark-menu" className="mobile-drawer" aria-labelledby="menu-title"
      onClose={() => setMenuOpen(false)} onClick={event => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}>
      <div className="drawer-shell">
        <header className="drawer-heading"><strong id="menu-title">Benchmarks</strong>
          <button className="drawer-close" type="button" autoFocus aria-label="Close benchmark menu" onClick={() => drawer.current?.close()}><Icon name="x" size={21} /></button>
        </header>
        <SectionNavigation active={section} choose={chooseSection} methodology={() => drawer.current?.close()} counts={sectionCounts} />
        {report && <a className="drawer-download" href={reports + 'runs/' + report.id + '.json'} download>Download run JSON</a>}
      </div>
    </dialog>
    <div className="layout">
      <aside className="sidebar"><SectionNavigation active={section} choose={chooseSection} counts={sectionCounts} /></aside>
      <main id="benchmark-results" tabIndex={-1}>
        <section className="hero">
          <div className="hero-copy"><div className="eyebrow">NODE.JS LOGGER BENCHMARKS</div><h1>TracerNest benchmark results</h1>
            <p>Explore measured logging speed, log retention and package footprint for tracernest-logger. Each result links to the test that produced it.</p>
            <div className="hero-actions">
              <a className="hero-link" href="#overview">Explore results</a>
              <button className="hero-link" onClick={() => chooseSection('comparison')}>Compare loggers</button>
              <a className="hero-link" href={base + 'methodology.html'}>Methodology</a>
              <a className="hero-link" href="https://tracernest.info/">Official TracerNest website</a>
              {report && <a className="hero-link" href={reports + 'runs/' + report.id + '.json'} download>Raw run JSON</a>}
            </div>
          </div>
          {report && <div className="release"><span className="release-icon" aria-hidden="true"><Icon name="bar-chart-2" size={18} /></span><div>
            <strong>TracerNest v{report.version}</strong><span>{humanize(report.profile)} profile · {date.format(new Date(report.generatedAt))} UTC</span>
            <div className="release-pills">
              <span>{testedLoggers.size} logger targets</span><span>{report.results.length} planned cases</span>
              <span>{sampleCount} samples/case</span>
              {sampleCount !== undefined && sampleCount < 10 && <span className="badge skipped">Preliminary (&lt;10 samples)</span>}
            </div>
          </div></div>}
        </section>

        {error && <p className="notice error" role="alert">{error} <button type="button" className="subtle-button" onClick={() => run ? (setRun(''), setError('')) : location.reload()}>{run ? 'Return to latest run' : 'Retry'}</button></p>}
        {!report && !error && <p className="notice" role="status">{report === null ? 'There are no published runs yet.' : 'Loading benchmark results…'}</p>}
        {report && env && <>
          <Findings report={report} peakLogging={peakLogging} inspect={inspect} />
          <details className="run-coverage"><summary>Run coverage · {count('passed')} measured of {report.results.length} planned · {count('failed')} failed</summary>
          <div className="overview" aria-label="Run overview">
            <div><span>Measured workloads</span><strong>{count('passed')}<small> / {report.results.length}</small></strong><p>{report.results.length ? number.format(count('passed') / report.results.length * 100) : '—'}% coverage</p>
              <progress className="coverage" aria-label="Workload measurement coverage" value={count('passed')} max={report.results.length} /></div>
            <div><span>Skipped workloads</span><strong>{count('skipped')}</strong><p>Planned cases without results (e.g. unavailable remote DBs)</p></div>
            <div><span>Unsupported cases</span><strong>{count('unsupported')}</strong><p>Cases outside the configured adapter’s coverage</p></div>
            <div><span>Execution</span><strong>{sampleCount}<small> samples / case</small></strong><p>{count('failed')} failed · Node {env.node}</p>
              <p>{testedLoggers.size} measured logger targets</p><p>Duration {report.durationMs === undefined ? 'Not Recorded' : value('elapsedMs', report.durationMs)}</p></div>
          </div>

          </details>
          <section className="card results" aria-labelledby="section-heading">
            <div className="card-heading">
              <div><h2 id="section-heading" tabIndex={-1}>{advanced ? sections[section] : 'Explore benchmark evidence'}</h2>
                <p>{!advanced ? 'Inspect test configurations, logger comparisons and individual measurements.' : section === 'tracernest' ? 'Comprehensive TracerNest Logger benchmarks across throughput, HTTP monitoring, retention, memory, CPU, security, and resilience.'
                  : comparison ? 'Compare the configured logging paths from a single run.' : section === 'regression'
                  ? 'Review changes between comparable published releases.' : 'Inspect measured values, visual analytics, and matched baselines where available.'}</p></div>
              <button type="button" className="export-button" aria-expanded={advanced} onClick={() => setAdvanced(!advanced)}>{advanced ? 'Hide technical details' : 'View technical details'}</button>
              <RunPicker latest={data?.latest?.id} run={run} history={data?.history ?? []} directory={reports}
                onChange={id => { setError(''); setRun(id); reset(); }} />
            </div>
            {advanced && <>
            {comparison && <div className="segmented" aria-label="Comparison workload">
              {modes.map(item => <button key={item.id} aria-pressed={mode === item.id} onClick={() => { setMode(item.id); reset(); }}>{item.label}</button>)}
            </div>}

            {section === 'tracernest' && <>
              <div className="tracernest-highlights" aria-label="TracerNest benchmark highlights">
                <div><span>Peak logging throughput</span><strong>{peakLogging ? value('operationsPerSecond', peakLogging.metrics?.operationsPerSecond?.median, true) : '—'}</strong><p>{peakLogging ? humanize(peakLogging.workload) : 'Not measured'}</p></div>
                <div><span>5k retention steady rate</span><strong>{retentionSteady ? value('steadyOpsPerSecond', retentionSteady.metrics?.steadyOpsPerSecond?.median, true) : '—'}</strong><p>{retentionSteady ? humanize(retentionSteady.workload) : 'Not measured'}</p></div>
                <div><span>Fastest HTTP mean latency</span><strong>{fastestHttp ? value('latencyMeanMs', fastestHttp.metrics?.latencyMeanMs?.median) : '—'}</strong><p>{fastestHttp ? humanize(fastestHttp.workload) : 'Not measured'}</p></div>
                <div><span>Cold import time</span><strong>{coldImport ? value('coldImportMs', coldImport.metrics?.coldImportMs?.median) : '—'}</strong><p>{coldImport ? humanize(coldImport.workload) : 'Not measured'}</p></div>
              </div>
              {tracerCategoryStats.length > 0 && <div className="tracernest-suite-grid">
                <section className="chart-panel" aria-labelledby="suite-coverage-title">
                  <div className="chart-heading">
                    <div><h3 id="suite-coverage-title">TracerNest category coverage</h3><p>Measured vs planned workloads per category · Click any bar to explore</p></div>
                  </div>
                  <div className="chart">
                    {tracerCategoryStats.map(item => <button key={item.cat} type="button" className="bar-row featured" onClick={() => chooseSection(item.cat)}>
                      <span className="bar-label">{item.label}</span>
                      <span className="bar-track"><span style={{ width: (item.total > 0 ? item.passed / item.total * 100 : 0) + '%' }} /></span>
                      <strong>{item.passed} / {item.total}</strong>
                    </button>)}
                  </div>
                </section>
              </div>}
            </>}
            {!comparison && section !== 'regression' && <SectionAnalytics rows={filtered} scopedCount={scoped.length} metrics={metrics}
              metric={sectionMetric} onMetric={setSectionMetric} open={select} selected={selected?.id} />}
            {ranked && <details className="context"><summary>Select libraries to compare</summary>
              <p>All libraries are shown until you select a subset.</p>
              {availableTargets.map(target => <label className="target-choice" key={target}><input type="checkbox"
                checked={librarySet.includes(target)} onChange={event => setLibrarySet(event.target.checked ? [...librarySet,target] : librarySet.filter(item => item !== target))}/>{targetName(target)}</label>)}
            </details>}
            {ranked && <PairVerdict rows={filtered} metric={metric} inspect={select} />}
            {ranked && <div className="comparison-grid">
              <section className="chart-panel" aria-labelledby="chart-title">
                <div className="chart-heading"><div><h3 id="chart-title">{metricLabel(metric)}</h3><p>Median across samples · {direction(metric) === 'lower' ? 'Lower is better' : 'Higher is better'}</p></div>
                  <label className="control"><span className="sr-only">Chart metric</span><select value={metric} onChange={event => setMetric(event.target.value)}>
                    {metrics.map(key => <option key={key} value={key}>{metricLabel(key)}</option>)}
                  </select></label></div>
                <ThroughputChart rows={filtered} metric={metric} open={select} selected={selected?.id} />
                <MetricGuide metric={metric} /><div className="chart-legend">
                  {own && <p className="chart-key"><span aria-hidden="true" /> TracerNest</p>}
                  <p className="chart-hint">Click any bar to inspect configuration and raw samples</p>
                </div>
              </section>
              <aside className="insight" aria-label="Comparison insights">
                <h3>Different output paths</h3>
                <p>{new Set(leaders.map(row => row.target)).size} measured loggers in this view.</p>
                {topLeader && <div className="tracer-position">
                  <strong>First by {metricLabel(metric).toLowerCase()} · {targetName(topLeader.target)}</strong>
                  <span>{value(metric, topLeader.metrics![metric].median, true)}</span>
                </div>}
                {own && <div className="tracer-position">
                  <strong>TracerNest · measured configuration</strong>
                  <span>{value(metric, own.metrics![metric].median, true)}</span>
                </div>}
                <ul className="insight-list">
                  <li>Inputs match within each workload. Different output configurations prevent a like-for-like winner.</li>
                  <li>TracerNest retains searchable records in memory</li>
                  <li>Other configured sinks discard output</li>
                  <li>Select any row for sink, serialization &amp; completion details</li>
                </ul>
              </aside>
            </div>}

            {section === 'regression' ? <><Suspense fallback={<p className="empty" role="status">Loading history analysis…</p>}>
              <HistoryAnalysis key={report.id} report={report} history={data?.history ?? []} base={reports} />
            </Suspense><div className="context">
              <h3>{regression?.results.length ? 'Comparable release changes' : 'No regression measurements for this run'}</h3>
              <p>{regression?.reason ?? (regression?.results.length ? 'Matched against run ' + regression.baselineRun : 'Published regression data is available for the latest run.')}</p>
              {!!regression?.results.length && <div className="table-scroll"><table><thead><tr><th>Workload</th><th>Throughput change</th><th>Mean latency change</th></tr></thead>
                <tbody>{regression.results.map(row => <tr key={row.id}><th scope="row">{humanize(row.id.replaceAll('/', ' / '))}</th>
                  <td className={row.throughputChangePercent > 0 ? 'positive' : row.throughputChangePercent < 0 ? 'caution' : ''}>
                    {row.throughputChangePercent > 0 && '+'}{number.format(row.throughputChangePercent)}%</td><td>{value('latencyMeanMs', row.additionalLatencyMs)}</td></tr>)}</tbody></table></div>}
              {regression && <a href={reports + 'regression.json'} download>Download regression data</a>}
            </div></> : <>
              {series.length > 1 && <Suspense fallback={<p role="status">Loading measurements…</p>}>
                <Observations points={series} metric={seriesMetric} xLabel={section === 'load' ? 'Offered requests/s' : 'Records processed'}
                  title={section === 'load' ? 'Load versus tail latency' : 'Heap across 5,000-capacity checkpoints'} />
              </Suspense>}
              <div className="table-heading"><div><h3>{ranked ? 'Detailed comparison' : 'Workload results'}</h3>
                <p>{filtered.length} of {scoped.length} cases · Select any row to inspect configuration, statistics and raw samples</p></div>
                <div className="filters"><label className="control">Search results<input type="search" placeholder="Logger or workload" value={query} onChange={event => setQuery(event.target.value)} /></label>
                  {availableTargets.length > 1 && <label className="control">Logger / target<select value={targetFilter} onChange={event => setTargetFilter(event.target.value)}>
                    <option value="all">All targets ({availableTargets.length})</option>
                    {availableTargets.map(item => <option key={item} value={item}>{targetName(item)}</option>)}
                  </select></label>}
                  <label className="control">Status<select value={status} onChange={event => setStatus(event.target.value)}>
                    <option value="all">All statuses</option>{Object.entries(statusLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                  </select></label>
                  {hasFilters && <button type="button" className="export-button" onClick={reset}>Clear filters</button>}
                  <button type="button" className="export-button" disabled={!filtered.length}
                    onClick={() => saveExport(report.id + '.csv', samplesCsv(report, filtered), 'text/csv;charset=utf-8')}>Export CSV</button></div></div>
              {filtered.length > 0 ? <ResultsTable rows={filtered} metrics={metrics} all={all} versions={report.versions}
                ranked={ranked} sort={sort || (ranked ? metric : '')} reverse={reverse} onSort={key => {
                  setReverse(key === (sort || (ranked ? metric : '')) && !reverse);
                  setSort(key);
                }} onSelect={select} selected={selected?.id} />
                : <div className="empty"><p>{scoped.length ? 'No cases match these filters.' : 'This run has no cases in this section. Try another published run.'}</p>
                  {hasFilters && <button type="button" className="subtle-button" onClick={reset}>Clear active filters</button>}</div>}
              {comparison && mode === 'capabilities' && <CapabilityMatrix rows={filtered} select={select} />}
              {selected && <div id="samples"><Samples row={selected} close={() => setSelected(undefined)} /></div>}
              {section === 'load' && passingRates.length > 0 && <p className="context">Highest tested constant rate within all thresholds was {number.format(Math.max(...passingRates))} requests/s.</p>}
              {section === 'footprint' && <p className="context">{report.npmInstallMs === undefined ? 'Registry install timing is unavailable for this run.' : 'The npm install took ' + value('elapsedMs', report.npmInstallMs) + '.'}
                {' '}The declared TracerNest Node.js range is {report.packageCompatibility?.[tracer]?.node ?? 'unspecified'}.</p>}
            </>}
          </>}
          </section>
          {advanced && comparison && <section id="comparison-features" tabIndex={-1} aria-label="Logger features and recommendations">
            <Suspense fallback={<p role="status">Loading package comparisons…</p>}><Features report={report} /></Suspense>
          </section>}
          <div className="evidence" id="methodology">
            <article className="card evidence-card"><h2>Methodology</h2>
              <p>The <a href="https://tracernest.info/">TracerNest project</a> maintains this portal. <a href={base + 'results.html'}>Published measurements</a> · <a href={base + 'install.html'}>Install tracernest-logger</a>. <a href={base + 'methodology.html'}>Read the benchmark methodology</a>.</p>
              <p>Each workload uses {report.settings.warmups} warm-up iteration(s) and {sampleCount} measured samples in isolated Node.js processes. The table shows medians. Select a row for its range, variability and workload settings.</p>
              <p>Use matched baselines to assess changes in HTTP, startup and other instrumented workloads. HTTP timings include a local loopback client and server. Runner hardware and contention can affect results.</p>
              <div className="evidence-links"><a href={reports + 'runs/' + report.id + '.json'} download>Raw samples</a><a href={reports + 'history.json'} download>Run index</a><a href={reports + 'versions/' + report.version + '.json'} download>Version index</a>
                <a href={reports + 'manifest.json'} download>Artifact checksums</a>
                <button type="button" className="subtle-button" onClick={() => saveExport(report.id + '-configuration.json',
                  JSON.stringify({ id: report.id, profile: report.profile, settings: report.settings, versions: report.versions, workloads: report.results.map(({ id, operations, target, parameters }) => ({ id, operations, target, parameters })) }, null, 2), 'application/json')}>Download configuration</button>
                {report.id === data?.latest?.id && <><a href={reports + 'summary.md'} download>Run summary</a><a href={reports + 'comparison.json'} download>Comparison data</a><a href={reports + 'environment.json'} download>Environment JSON</a></>}
                <a href="https://github.com/ankit-kumar-khandelwal/tracernest-benchmark">Benchmark source</a><a href={base + 'history.json'} download>Legacy runs</a></div>
            </article>
            <article className="card evidence-card"><h2>Execution environment</h2><p>{env.cpu} · {env.platform} · Node {env.node}</p><details><summary>Hardware and software details</summary><dl className="environment">
              <div><dt>CPU</dt><dd>{env.cpu} · {env.availableCpus} available cores</dd></div>
              <div><dt>Runtime</dt><dd>Node {env.node} · V8 {env.v8}</dd></div>
              <div><dt>System</dt><dd>{env.platform} {env.release} · {env.arch}</dd></div>
              <div><dt>Memory</dt><dd>{short.format(env.memoryBytes / 2 ** 30)} GiB</dd></div>
              <div><dt>Runner</dt><dd>{env.runner ?? 'Local'} {env.runnerImage}</dd></div>
              <div><dt>Commit</dt><dd>{env.commit ?? 'Not Recorded'}</dd></div>
              <div><dt>CPU cores</dt><dd>{env.logicalCpus} logical · Physical cores Not Recorded</dd></div>
              <div><dt>Flags</dt><dd>{env.runtimeFlags?.join(' ') ?? 'Not Recorded'}</dd></div>
              <div><dt>Method</dt><dd>Revision {report.methodology} · Schema {report.schemaVersion}</dd></div>
            <div><dt>Runner image</dt><dd>{env.runnerImage ?? 'Not Recorded'}</dd></div>
              <div><dt>Packages</dt><dd>{Object.entries(report.versions).map(([key,version]) => targetName(key) + ' ' + version).join(', ')}</dd></div>
              <div><dt>Storage</dt><dd>Per workload. Inspect its configuration and output destination.</dd></div>
            </dl></details>{env.runUrl && <a href={env.runUrl}>Verify GitHub Actions run</a>}</article>
          </div>
        </>}
      </main>
    </div>
    <SiteFooter base={base} />
  </>;
}

const root = document.getElementById('root');
if (root) createRoot(root).render(<Dashboard />);

