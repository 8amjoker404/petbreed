import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const uploadDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../backend/uploads/browser-test');

function mysql(sql: string) {
  return new Promise<void>((resolve, reject) => {
    const child = spawn('node', ['-e', `
      const mysql = require('mysql2/promise');
      (async () => {
        const connection = await mysql.createConnection({ host: '127.0.0.1', user: 'root', password: 'petlov_root_dev', multipleStatements: true, allowPublicKeyRetrieval: true });
        await connection.query(${JSON.stringify(sql)});
        await connection.end();
      })().catch((error) => { console.error(error.message); process.exit(1); });
    `], { cwd: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../backend') });
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`Browser database teardown exited ${code}`))));
  });
}

export default async function globalTeardown() {
  if (process.env.PETLOV_KEEP_BROWSER_DB === '1') return;
  await mysql('DROP DATABASE IF EXISTS petlov_browser');
  fs.rmSync(uploadDir, { recursive: true, force: true });
}
