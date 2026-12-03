export const featureNames = {
  dashboard: 'Built-in dashboard',
  http: 'HTTP request logging',
  masking: 'Sensitive data masking',
  database: 'Database storage',
  streaming: 'Live log viewer',
  encryption: 'Encrypted log storage',
  roles: 'Dashboard access roles',
  retention: 'Retention policies',
  license: 'Open-source license',
};
export type Feature = keyof typeof featureNames;
type EvidenceState = 'available' | 'extension' | 'unavailable' | 'na' | 'unknown';
type Entry = readonly [EvidenceState, string];
type Review = { versions: string[]; license: string; features?: Partial<Record<Feature, Entry>> };

// Each entry is scoped to the publisher's package archive reviewed for that version.
const reviews: Record<string, Review> = {
  'tracernest-logger': { versions: ['2.0.1', '2.0.2'], license: 'Apache-2.0', features: {
    dashboard: ['available', 'Mount the viewer on the application’s existing HTTP server.'],
    http: ['available', 'Middleware captures request and response details.'],
    masking: ['available', 'Masks sensitive fields in captured payloads.'],
    database: ['available', 'Includes local SQLite storage.'],
    streaming: ['available', 'Streams log events to the web viewer using server-sent events.'],
    encryption: ['available', 'Supports encrypted payload storage in the SQL store.'],
    roles: ['available', 'Admin, Developer and Viewer roles govern dashboard permissions.'],
    retention: ['available', 'Configure retention policies for stored logs.'],
  } },
  errsole: { versions: ['2.18.2'], license: 'MIT', features: {
    dashboard: ['available', 'Search and filter captured logs in the built-in web dashboard.'],
    database: ['extension', 'Configure a storage adapter, such as errsole-sqlite.'],
  } },
  pino: { versions: ['10.4.0'], license: 'MIT', features: {
    masking: ['available', 'Configure redaction paths in the logger options.'],
    http: ['extension', 'Install and configure pino-http for request logging.'],
  } },
  tslog: { versions: ['5.5.0'], license: 'MIT', features: {
    masking: ['available', 'The full logger supports key, path and regular-expression masking.'],
  } },
  signale: { versions: ['1.4.0'], license: 'MIT', features: {
    masking: ['available', 'The secrets option filters specified values from messages and metadata.'],
  } },
  winston: { versions: ['3.19.0'], license: 'MIT' },
  bunyan: { versions: ['1.8.15'], license: 'MIT' },
  log4js: { versions: ['6.9.1'], license: 'Apache-2.0' },
  loglevel: { versions: ['1.9.2'], license: 'MIT' },
  roarr: { versions: ['7.21.7'], license: 'BSD-3-Clause' },
  bole: { versions: ['6.0.15'], license: 'MIT' },
};

export function evidenceFor(target: string, version: string | undefined, feature: Feature): Entry {
  if (target === 'console' && feature === 'license') return ['na', 'The Node.js built-in console has no separate logger package.'];
  const review = reviews[target];
  if (version && review?.versions.includes(version)) {
    if (feature === 'license') return ['available', review.license];
    const entry = review.features?.[feature];
    if (entry) return entry;
  }
  return ['unknown', 'This capability has not been verified for this version.'];
}

export const stateLabels: Record<EvidenceState, string> = {
  available: '✓ Verified', extension: '+ Add-on', unavailable: '× Unavailable', na: '— N/A', unknown: '? Unverified',
};
