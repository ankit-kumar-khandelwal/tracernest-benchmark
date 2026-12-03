import type { Report } from '../benchmark/model.mts';
import { rank, targetName, tracer } from './analysis.mts';
import { evidenceFor, featureNames, stateLabels, type Feature } from './feature-evidence.mts';
import { jsonLogger, verdict } from './verdict.mts';

const features = Object.keys(featureNames) as Feature[];
const source = (target: string, version: string) =>
  'https://www.npmjs.com/package/' + encodeURIComponent(target) + '/v/' + encodeURIComponent(version);

export default function Features({ report }: { report: Report }) {
  const targets = [...new Set(report.results.filter(row => row.category === 'comparison' || row.target === tracer)
    .flatMap(row => row.target ? [row.target] : []))];
  const verified = (target: string, key: Feature) => targets.includes(target) &&
    evidenceFor(target, report.versions[target], key)[0] === 'available';
  const viewers = targets.filter(target => verified(target, 'dashboard'));
  const masking = targets.filter(target => verified(target, 'masking'));
  const metric = 'operationsPerSecond';
  const structured = rank(report.results.filter(row => row.workload === 'structured' && jsonLogger(row)), metric);
  const fastest = structured[0];
  const leads = fastest && structured.length > 1 &&
    structured.slice(1).every(row => verdict(fastest, row, metric).state === 'leads');
  return <>
    <section className="card evidence-card" id="features">
      <h2>Feature comparison</h2>
      <p>Capabilities of the packages in this run. Open a package version to inspect its documentation. An unverified cell means the review is still open.</p>
      {!targets.length ? <p>This report contains no logger targets.</p> :
        <details><summary>Compare features across {targets.length} targets</summary>
          <div className="table-scroll" role="region" aria-label="Scrollable logger capabilities" tabIndex={0}>
            <table><caption>Product capabilities by tested version</caption>
              <thead><tr><th scope="col">Logger</th>{features.map(feature => <th key={feature} scope="col">{featureNames[feature]}</th>)}</tr></thead>
              <tbody>{targets.map(target => <tr key={target}>
                <th scope="row">{targetName(target)}<small>{report.versions[target] ?
                  <a href={source(target, report.versions[target])}>v{report.versions[target]}</a> :
                  target === 'console' ? 'Node ' + report.environment.node : 'Version not recorded'}</small></th>
                {features.map(feature => {
                  const [state, detail] = evidenceFor(target, report.versions[target], feature);
                  return <td key={feature}><span className={state === 'available' ? 'positive' : state === 'extension' ? 'caution' : undefined}>
                    {stateLabels[state]}</span>{state !== 'unknown' && <small>{detail}</small>}</td>;
                })}
              </tr>)}</tbody>
            </table>
          </div>
        </details>}
    </section>
    <div className="evidence">
      <article className="card evidence-card" id="why-tracernest">
        <h2>Why TracerNest?</h2>
        {verified(tracer, 'dashboard') ? <>
          <p>Inspect requests, responses and live logs in a dashboard on your application’s own server. The SQLite store keeps data on your infrastructure. Use dashboard roles to control who can see it and retention policies to manage how long it stays.</p>
          <a href={source(tracer, report.versions[tracer])}>TracerNest {report.versions[tracer]} documentation</a>
        </> : <p>Feature documentation for the TracerNest version in this run has yet to be verified.</p>}
      </article>
      <article className="card evidence-card" id="recommendations">
        <h2>Which Logger Is Right for You?</h2>
        {viewers.length > 0 && <p><strong>For browsing logs.</strong> {viewers.map(targetName).join(' and ')} {viewers.length === 1 ? 'includes' : 'include'} a built-in dashboard.</p>}
        {masking.length > 0 && <p><strong>For sensitive data.</strong> Masking options are available in {masking.map(targetName).join(', ')}. Check which fields or values each can mask.</p>}
        <p><strong>For structured logging speed.</strong> {leads ? targetName(fastest.target) + ' recorded the highest throughput among the measured JSON discard sinks. Consider it for applications with a similar output path.' :
          'Compare the same payload and output destination. Retaining a searchable record adds work beyond writing to a discard sink.'} <a href="#section-heading">See throughput evidence</a>.</p>
        <a href="#features">Inspect the feature evidence</a>
      </article>
    </div>
  </>;
}
