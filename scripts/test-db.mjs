// Implements: Doc: docs/plans/2026-12-29-reconstruction-plan.md §25
// Runs the database tests on a throwaway XAMPP database. Never touches the real one.
//   node scripts/test-db.mjs
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const BIN = process.env.MYSQL_BIN ?? 'C:/xampp/mysql/bin';
const PORT = '3398';
const data = mkdtempSync(path.join(tmpdir(), 'njms-test-db-'));
const connect = ['-h127.0.0.1', `-P${PORT}`, '-uroot'];
const env = { ...process.env, DATABASE_URL: `mysql://root@127.0.0.1:${PORT}/njms_test`, NJMS_TEST_DB: '1' };
const run = (cmd) => execFileSync(cmd, { env, stdio: 'inherit', shell: true });

execFileSync(path.join(BIN, 'mysql_install_db.exe'), [`--datadir=${data}`], { stdio: 'ignore' });
const server = spawn(path.join(BIN, 'mysqld.exe'), ['--no-defaults', `--datadir=${data}`, `--port=${PORT}`, '--bind-address=127.0.0.1'], { stdio: 'ignore' });
let failed = false;
try {
  for (let i = 0; ; i++) {
    try {
      execFileSync(path.join(BIN, 'mysql.exe'), [...connect, '-e', 'CREATE DATABASE njms_test CHARACTER SET utf8mb4'], { stdio: 'ignore' });
      break;
    } catch (error) {
      if (i > 60) throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500);
    }
  }
  run('npx prisma db push --skip-generate');
  run('npx vitest run db.test --no-file-parallelism');
} catch {
  failed = true;
} finally {
  try {
    execFileSync(path.join(BIN, 'mysqladmin.exe'), [...connect, 'shutdown'], { stdio: 'ignore' });
  } catch {
    server.kill();
  }
  await new Promise((resolve) => (server.exitCode === null ? server.on('exit', resolve) : resolve()));
  rmSync(data, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
