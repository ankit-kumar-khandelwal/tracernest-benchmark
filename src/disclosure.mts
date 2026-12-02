import type { Result } from '../benchmark/model.mts';

const serialization: Record<string, string> = {
  'tracernest-logger': 'Programmatic record and metadata retained as objects',
  pino: 'Pino JSON, base fields disabled', winston: 'Winston timestamp and JSON',
  bunyan: 'Bunyan JSON with benchmark logger name', log4js: 'JSON.stringify on the appender event',
  roarr: 'Roarr JSON', bole: 'Bole JSON with benchmark logger name',
  tslog: 'tslog JSON transport', loglevel: 'Console text through stdout',
  signale: 'Signale formatted text', console: 'Node Console text formatting',
  errsole: 'Errsole message and metadata delivered to custom storage callback',
};

export function comparisonDisclosure(row: Result) {
  const target = row.target ?? '';
  if (row.category !== 'comparison' || row.status !== 'passed' || !serialization[target]) return;
  const retains = target === 'tracernest-logger';
  const asynchronous = target === 'errsole';
  return {
    Input: row.workload === 'structured'
      ? 'Request completed (17 UTF-8 bytes) and metadata with request ID, duration and nested response status and size. Encoded output length varies by adapter.'
      : 'Request completed (17 UTF-8 bytes), without metadata.',
    Destination: retains ? 'In-process searchable ring' : asynchronous ? 'Custom counting storage callback' : 'In-process discard sink with a write counter',
    Serialization: serialization[target],
    Buffering: retains ? 'Bounded ring' : asynchronous ? 'Library queue; pending deliveries included in elapsed time' : 'Synchronous counting sink; transport defaults apply',
    Retention: retains ? (row.parameters?.cap ?? 'Not Recorded') + ' configured entries; persistence disabled'
      : 'Output is discarded after delivery to the counting sink; persistence disabled',
    Features: retains ? 'Programmatic info logging; HTTP and process-output interception disabled; no subscribers or alert destination configured'
      : 'Info logging with benchmark adapter defaults; dashboard and persistence excluded',
    Concurrency: 'One producer; each measured sample executes in a separate process',
    Completion: retains ? 'Synchronous log calls; ring occupancy verified after timing'
      : asynchronous ? 'Waits for the expected deliveries inside timing' : 'Calls measured; expected sink deliveries verified after timing; no durable flush',
  };
}

