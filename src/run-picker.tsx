import { useEffect, useState } from 'react';
import type { RunReference } from '../benchmark/model.mts';
import { date, humanize, targetName } from './analysis.mts';

type Entry = { id: string; environment: string; versions: Record<string, string> };
const isRecord = (input: unknown): input is Record<string, unknown> => !!input && typeof input === 'object' && !Array.isArray(input);
function isEntry(input: unknown): input is Entry {
  return isRecord(input) && typeof input.id === 'string' && typeof input.environment === 'string' && isRecord(input.versions) &&
    Object.values(input.versions).every(version => typeof version === 'string');
}

export function RunPicker({ latest, run, history, directory, onChange }: {
  latest?: string; run: string; history: RunReference[]; directory: string; onChange: (run: string) => void;
}) {
  const [profile, setProfile] = useState('');
  const [version, setVersion] = useState('');
  const [environment, setEnvironment] = useState('');
  const [metadata, setMetadata] = useState<Entry[]>([]);
  useEffect(() => {
    const request = new AbortController();
    fetch(directory + 'run-filters.json', { signal: request.signal }).then(async response => {
      if (!response.ok) return;
      const entries: unknown = await response.json();
      if (!request.signal.aborted && Array.isArray(entries) && entries.every(isEntry)) setMetadata(entries);
    }).catch(() => {});
    return () => request.abort();
  }, [directory]);
  const items = new Map(metadata.map(item => [item.id, item]));
  const packages = (entry: Entry | undefined) => Object.entries(entry?.versions ?? {}).map(([name, value]) => targetName(name) + ' ' + value);
  const available = history.filter(item => (!profile || item.profile === profile) &&
    (!version || packages(items.get(item.id)).includes(version)) && (!environment || items.get(item.id)?.environment === environment));
  const selection = run || latest;
  const profiles = [...new Set(history.map(item => item.profile))].sort();
  const versions = [...new Set(metadata.flatMap(item => packages(item)))].sort();
  const environments = [...new Set(metadata.map(item => item.environment))].sort();
  return <div className="run-picker">
    <label className="control">Published run<select value={run} onChange={event => onChange(event.target.value)}>
      <option value="">Latest published run</option>
      {history.filter(item => item.id !== latest && (item.id === selection || available.includes(item))).map(item =>
        <option key={item.id} value={item.id}>v{item.version} · {humanize(item.profile)} · {date.format(new Date(item.generatedAt))}</option>)}
    </select></label>
    <details><summary>Filter run options</summary>
      <div className="filters">
        <label className="control">Benchmark profile<select value={profile} onChange={event => setProfile(event.target.value)}>
          <option value="">All profiles</option>{profiles.map(item => <option key={item} value={item}>{humanize(item)}</option>)}</select></label>
        <label className="control">Package version<select value={version} disabled={!versions.length} onChange={event => setVersion(event.target.value)}>
          <option value="">All versions</option>{versions.map(item => <option key={item}>{item}</option>)}</select></label>
        <label className="control">Execution environment<select value={environment} disabled={!environments.length} onChange={event => setEnvironment(event.target.value)}>
          <option value="">All environments</option>{environments.map(item => <option key={item}>{item}</option>)}</select></label>
      </div>
      <small role="status">{available.length} matching runs. The current and latest runs are always selectable.</small>
    </details>
  </div>;
}
