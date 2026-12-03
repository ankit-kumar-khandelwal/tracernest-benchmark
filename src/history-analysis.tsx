import Observations from './observations';
import { useEffect, useState } from 'react';
import { compatibilityReasons, matchingWorkload } from '../benchmark/compatibility.mts';
import { parseReport } from '../benchmark/schema.mts';
import type { Report, RunReference } from '../benchmark/model.mts';
import { date, humanize, number, value } from './analysis.mts';

export default function HistoryAnalysis({ report, history, base }: { report: Report; history: RunReference[]; base: string }) {
  const [trendWorkload, setTrendWorkload] = useState('');
  const [selected, setSelected] = useState('');
  const [older, setOlder] = useState<Report>();
  const [error, setError] = useState('');
  const reference = history.find(run => run.id === selected);
  useEffect(() => {
    if (!reference) return;
    const signal = new AbortController();
    fetch(base + reference.path, { signal: signal.signal }).then(async response => {
      if (!response.ok) throw new Error('Cannot load the selected baseline.');
      const candidate = parseReport(await response.json());
      if (candidate.id !== reference.id) throw new Error('The run does not match its index.');
      if (!signal.signal.aborted) setOlder(candidate);
    }).catch((reason: Error) => { if (!signal.signal.aborted) setError(reason.message); });
    return () => signal.abort();
  }, [reference, base]);

  const previous = older?.id === selected ? older : undefined;
  const reasons = previous ? compatibilityReasons(report, previous) : [];
  const indexed = new Map(previous?.results.map(row => [row.id, row]));
  const pairs = previous && !reasons.length ? report.results.flatMap(row => {
    const before = indexed.get(row.id);
    return before && matchingWorkload(row, before) ? [{ row, before }] : [];
  }) : [];

  const selectedPair = pairs.find(pair => pair.row.id === trendWorkload) ?? pairs[0];
  const ordered = previous ? [previous, report].sort((a,b) => Date.parse(a.generatedAt) - Date.parse(b.generatedAt)) : [];
  const points = selectedPair ? ordered.map(item => ({
    label: 'v' + item.version + ' · ' + date.format(new Date(item.generatedAt)),
    x: Date.parse(item.generatedAt),
    y: (item === report ? selectedPair.row : selectedPair.before).metrics!.operationsPerSecond.median,
  })) : [];

  return <section className="context" aria-label="Compare archived runs">
    <h3>Compare published runs</h3>
    <label className="control">Baseline run<select value={selected} onChange={event => { setSelected(event.target.value); setError(''); }}>
      <option value="">Select a run</option>
      {history.filter(run => run.id !== report.id).map(run => <option key={run.id} value={run.id}>
        v{run.version} · {humanize(run.profile)} · {date.format(new Date(run.generatedAt))}
      </option>)}
    </select></label>
    {error && <p role="alert">{error}</p>}
    {selected && !previous && !error && <p role="status">Loading baseline run…</p>}
    {previous && <dl className="environment">{[previous, report].map((entry,index) => <div key={entry.id}>
      <dt>{index === 0 ? 'Baseline' : 'Selected'}</dt>
      <dd>v{entry.version} · {date.format(new Date(entry.generatedAt))} UTC · {entry.environment.cpu} · Node {entry.environment.node} · {entry.environment.commit ?? 'Commit not recorded'} {entry.environment.runUrl && <a href={entry.environment.runUrl}>Workflow run</a>}</dd>
    </div>)}</dl>}
    {previous && reasons.length > 0 && <div className="notice"><strong>Direct comparison unavailable</strong><ul>
      {reasons.map(reason => <li key={reason}>{reason}</li>)}</ul></div>}
    {previous && !reasons.length && !pairs.length && <p>These runs have no matching measured workloads.</p>}
    {selectedPair && <><label className="control">Trend workload<select value={selectedPair.row.id} onChange={event => setTrendWorkload(event.target.value)}>
      {pairs.map(({ row }) => <option key={row.id} value={row.id}>{humanize(row.workload)} · {row.target}</option>)}
    </select></label><Observations points={points.map((point,index) => ({ ...point, x: index + 1 }))} metric="operationsPerSecond" xLabel="Run" title="Throughput across two comparable runs" /></>}
    {!!pairs.length && <div className="table-scroll"><table><thead><tr><th>Workload</th><th>Baseline throughput</th><th>Selected throughput</th><th>Change</th></tr></thead>
      <tbody>{pairs.map(({ row, before }) => {
        const from = before.metrics!.operationsPerSecond.median;
        const to = row.metrics!.operationsPerSecond.median;
        const difference = from === 0 ? undefined : (to - from) / from * 100;
        return <tr key={row.id}><th scope="row">{row.id}</th><td>{value('operationsPerSecond', from)}</td>
          <td>{value('operationsPerSecond', to)}</td><td className={difference === undefined ? '' : difference > 0 ? 'positive' : difference < 0 ? 'caution' : ''}>
            {difference === undefined ? '—' : (difference > 0 ? '+' : '') + number.format(difference) + '%'}</td></tr>;
      })}</tbody></table></div>}
  </section>;
}

