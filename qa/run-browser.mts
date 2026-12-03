import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { preview } from 'vite';

const server = await preview({ base: '/tracernest-benchmark/', preview: { host: '127.0.0.1', port: 0 } });
try {
  const address = server.httpServer.address();
  if (!address || typeof address === 'string') throw new Error('Preview did not bind a TCP port.');
  const child = spawn(process.execPath, ['node_modules/playwright/cli.js', 'test', '--config', 'qa/playwright.config.mts', ...process.argv.slice(2)], { stdio: 'inherit', env: { ...process.env, PORTAL_TEST_URL: 'http://127.0.0.1:' + address.port } });
  const [code] = await once(child, 'exit');
  process.exitCode = code ?? 1;
} finally {
  await server.close();
}

