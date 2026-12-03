import type { Report, Result } from '../benchmark/model.mts';
import { humanize, number, tracer, value } from './analysis.mts';

type Props = { report: Report; peakLogging?: Result; inspect: (row: Result, metric: string) => void };

export function Findings({ report, peakLogging, inspect }: Props) {
  const own = report.results.filter(row => row.target === tracer && row.status === 'passed');
  const footprint = own.find(row => row.category === 'footprint' && row.workload === 'installed-package');
  const retention = own.find(row => row.category === 'retention' && row.workload === 'fifo-5000');
  const retained = retention?.metrics?.retainedCount?.median;
  const processed = retention?.metrics?.operations?.median;
  const verifiedRetention = retention && retained !== undefined && retained === retention.parameters?.cap && processed !== undefined && processed > retained;
  return <section className="findings" id="overview" aria-labelledby="findings-heading">
    <h2 id="findings-heading">Results at a glance</h2>
    <div className="findings-grid" id="advantages">
      {peakLogging && <article className="finding finding-peak" aria-labelledby="tracernest-peak-heading">
        <span>Peak logging speed</span>
        <h3 id="tracernest-peak-heading">TracerNest</h3>
        <strong>{value('operationsPerSecond', peakLogging.metrics?.operationsPerSecond?.median, true)}</strong>
        <p>{peakLogging.parameters?.shape === 'plain' ? 'Plain messages' : humanize(peakLogging.workload)} · {number.format(peakLogging.operations)} operations per sample.</p>
        <p>Highest median across TracerNest logging workloads in this run.</p>
        <button className="subtle-button" onClick={() => inspect(peakLogging, 'operationsPerSecond')}>View TracerNest peak evidence</button>
      </article>}
      {verifiedRetention && <article className="finding">
        <span>Bounded log retention</span>
        <h3>{number.format(retained)} logs kept</h3>
        <p>The in-memory buffer kept its configured capacity after processing {number.format(processed)} records per sample.</p>
        <button className="subtle-button" onClick={() => inspect(retention, 'retainedCount')}>View retention evidence</button>
      </article>}
      {footprint?.metrics?.directDependencies?.median === 0 && <article className="finding">
        <span>Package footprint</span>
        <h3>Zero direct runtime dependencies</h3>
        <p>The installed TracerNest package declares no direct runtime dependencies.</p>
        <button className="subtle-button" onClick={() => inspect(footprint, 'directDependencies')}>View package evidence</button>
      </article>}
    </div>
    {!peakLogging && !verifiedRetention && footprint?.metrics?.directDependencies?.median !== 0 &&
      <p className="empty">This run has no measured TracerNest highlights.</p>}
  </section>;
}
