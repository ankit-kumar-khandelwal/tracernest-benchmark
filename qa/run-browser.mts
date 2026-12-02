import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { preview } from 'vite';

const server = await preview({ base: '/tracernest-benchmark/', preview: { host: '127.0.0.1', port: 4193, strictPort: true } });
try {
  const child = spawn(process.execPath, ['node_modules/playwright/cli.js', 'test', '--config', 'qa/playwright.config.mts', ...process.argv.slice(2)], { stdio: 'inherit' });
  const [code] = await once(child, 'exit');
  process.exitCode = code ?? 1;
} finally {
  await server.close();
}

