import { TracerNestLogger, type TracerNestLoggerConfig } from 'tracernest-logger';

export const key = 'benchmark-synthetic-key-never-use-in-production';

export function createTracer(dataDir: string, bufferSize = 5000, config: TracerNestLoggerConfig = {}) {
  return new TracerNestLogger({
    dataDir, bufferSize, persistLogs: false, gracefulShutdown: false,
    interceptStdout: false, interceptStderr: false, interceptHttp: false,
    disableSetupApi: true, ...config,
  });
}

