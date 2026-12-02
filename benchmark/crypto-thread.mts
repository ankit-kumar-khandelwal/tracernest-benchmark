import assert from 'node:assert/strict';
import { parentPort, workerData } from 'node:worker_threads';
import { FastCrypto } from 'tracernest-logger';

const { count, bytes, operation, key } = workerData as { count: number; bytes: number; operation: string; key: string };
const plaintext = 'x'.repeat(bytes);
const encrypted = FastCrypto.encrypt(plaintext, key);
let output: string | ReturnType<typeof FastCrypto.encrypt> = plaintext;

assert(parentPort);
const port = parentPort;
port.on('message', (command: 'run' | 'verify') => {
  if (command === 'run') {
    for (let i = 0; i < count; i++) output = operation === 'encrypt'
      ? FastCrypto.encrypt(plaintext, key) : FastCrypto.decrypt(encrypted, key);
  } else assert.equal(typeof output === 'string' ? output : FastCrypto.decrypt(output, key), plaintext);
  port.postMessage(command);
});
port.postMessage('ready');

