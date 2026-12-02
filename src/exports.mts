import type { Report, Result } from '../benchmark/model.mts';
import { metricUnit } from '../benchmark/units.mts';

function cell(value: string | number) {
  const text = typeof value === 'string' && /^[\s]*[=+@-]/.test(value) ? "'" + value : String(value);
  return '"' + text.replaceAll('"', '""') + '"';
}

export function samplesCsv(report: Report, rows: Result[]) {
  const fields = ['Run ID', 'Workload ID', 'Target', 'Version', 'Status', 'Sample', 'Metric', 'Value', 'Unit', 'Reason'];
  const lines = rows.flatMap(row => {
    const prefix = [report.id, row.id, row.target ?? '', row.target ? report.versions[row.target] ?? '' : '', row.status];
    return row.samples?.length ? row.samples.flatMap((sample, index) => Object.entries(sample)
      .map(([metric, value]) => [...prefix, index + 1, metric, value, metricUnit(metric), row.reason ?? ''])) :
      [[...prefix, '', '', '', '', row.reason ?? '']];
  });
  return [fields, ...lines].map(row => row.map(cell).join(',')).join('\r\n') + '\r\n';
}

export function saveExport(filename: string, contents: string, type: string) {
  const url = URL.createObjectURL(new Blob([contents], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

