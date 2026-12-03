import { useState } from 'react';
import type { Result } from '../benchmark/model.mts';
import { metricLabel, number, targetName, tracer, value } from './analysis.mts';
import { tolerancePercent, verdict } from './verdict.mts';

export function PairVerdict({rows, metric, inspect}: {rows: Result[]; metric: string; inspect: (row:Result) => void}) {
  const [chosen, setChosen] = useState(tracer);
  const [reference, setReference] = useState('pino');
  const row = rows.find(item => item.target === chosen) ?? rows[0];
  const others = rows.filter(item => item !== row);
  const baseline = others.find(item => item.target === reference) ?? others[0];
  if (!row || !baseline) return <p className="context pair-verdict">Select at least two measured logger configurations for a verdict.</p>;
  const result = verdict(row,baseline,metric);
  const names = {
    failed: 'Benchmark failed', unavailable: 'Insufficient data', different: 'Different test configuration',
    comparable: 'Comparable performance', leads: targetName(row.target) + ' leads', trails: targetName(baseline.target) + ' leads',
  };
  return <section className="context" aria-label="Pairwise comparison"><h3>Compare two configurations</h3>
    <div className="filters"><label className="control">Logger<select value={row.id} onChange={event => setChosen(rows.find(item => item.id === event.target.value)!.target!)}>
      {rows.map(item => <option value={item.id} key={item.id}>{targetName(item.target)}</option>)}</select></label>
      <label className="control">Compare against<select value={baseline.id} onChange={event => setReference(others.find(item => item.id === event.target.value)!.target!)}>
        {others.map(item => <option value={item.id} key={item.id}>{targetName(item.target)}</option>)}</select></label></div>
    <p><strong className={'badge ' + (result.state === 'failed' ? 'failed' : result.state === 'different' ? 'skipped' : result.state === 'leads' && row.target === tracer ? 'passed' : '')}>
      {result.state === 'leads' && row.target === tracer ? '✓ ' : ''}{names[result.state]}</strong></p>
    {result.delta !== undefined ? <p>{metricLabel(metric)} differs by {value(metric,Math.abs(result.delta))}{result.percent === undefined ? ' (percentage unavailable against a zero baseline)' : ' (' + number.format(Math.abs(result.percent)) + '% of the baseline)'}. Differences within {tolerancePercent}% are labeled comparable.</p>
      : <p>{result.state === 'different' ? 'The adapters use different output, retention or completion settings. Inspect both paths before using their measurements to choose a logger.' : 'Both paths need a successful measurement of this metric.'}</p>}
    <div className="evidence-links">{[row,baseline].map(item => <button key={item.id} className="subtle-button" onClick={() => inspect(item)}>{targetName(item.target)} samples</button>)}</div>
  </section>;
}
