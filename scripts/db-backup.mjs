// Implements: FR-PLT-10 | Screen: S-80 | Doc: docs/plans/2026-12-29-reconstruction-plan.md §14
// Full SQL backup of the database in .env, pulled to this PC, with an optional restore test.
//   node scripts/db-backup.mjs --env <path to .env> --out <folder> [--verify]
// Reads the database only. --verify restores into a throwaway local MariaDB, never into a real one.
import { execFile, execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : fallback;
};
const BIN = process.env.MYSQL_BIN || 'C:/xampp/mysql/bin';
const bin = (name) => path.join(BIN, name);
const PORT = 3399;

const envText = readFileSync(arg('env', '.env'), 'utf8');
const rawUrl = envText.match(/^DATABASE_URL\s*=\s*["']?([^"'\r\n]+)/m)?.[1];
if (!rawUrl) throw new Error('DATABASE_URL not found in the env file');
const url = new URL(rawUrl);
const dbName = url.pathname.slice(1);
const remote = ['-h', url.hostname, '-P', url.port || '3306', '-u', decodeURIComponent(url.username)];
const remoteEnv = { ...process.env, MYSQL_PWD: decodeURIComponent(url.password) };
const local = ['--no-defaults', '-h', '127.0.0.1', '-P', String(PORT), '-u', 'root'];

const query = (conn, env, db, sql) =>
  execFileSync(bin('mysql.exe'), [...conn, '-N', '-B', '-e', sql, db], { env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
    .split(/\r?\n/)
    .filter(Boolean);

function rowCounts(conn, env, db) {
  const tables = query(conn, env, db, "SHOW FULL TABLES WHERE Table_type = 'BASE TABLE'").map((l) => l.split('\t')[0]);
  const sql = tables.map((t) => `SELECT '${t}', COUNT(*) FROM \`${t}\``).join(' UNION ALL ');
  return Object.fromEntries(query(conn, env, db, sql).map((l) => l.split('\t')).map(([t, n]) => [t, Number(n)]));
}

const run = (file, args, options) =>
  new Promise((resolve, reject) =>
    execFile(file, args, { ...options, maxBuffer: 16 * 1024 * 1024 }, (err, _out, stderr) => (err ? reject(new Error(stderr || err.message)) : resolve())),
  );

const sha256 = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');

const stamp = new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Kolkata' }).replace(/[: ]/g, '-');
const outDir = path.join(path.resolve(arg('out', 'backups')), stamp);
mkdirSync(outDir, { recursive: true });
const dumpFile = path.join(outDir, `${dbName}.sql`);

console.log(`Backing up ${dbName} from ${url.hostname} ...`);
const counts = rowCounts(remote, remoteEnv, dbName);
await run(
  bin('mysqldump.exe'),
  [...remote, '--single-transaction', '--skip-lock-tables', '--routines', '--triggers', '--hex-blob', '--default-character-set=utf8mb4', `--result-file=${dumpFile}`, dbName],
  { env: remoteEnv },
);
if (!readFileSync(dumpFile, 'utf8').includes('-- Dump completed')) throw new Error('Dump is incomplete');

const manifest = {
  takenAt: stamp,
  database: dbName,
  file: path.basename(dumpFile),
  bytes: statSync(dumpFile).size,
  sha256: sha256(dumpFile),
  tables: Object.keys(counts).length,
  rows: Object.values(counts).reduce((a, b) => a + b, 0),
  counts,
  restoreTest: 'not run',
};
const saveManifest = () => writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
saveManifest();
console.log(`Saved ${dumpFile}: ${manifest.tables} tables, ${manifest.rows} rows, ${manifest.bytes} bytes`);

if (process.argv.includes('--verify')) {
  const work = mkdtempSync(path.join(tmpdir(), 'njms-restore-'));
  const data = path.join(work, 'data');
  execFileSync(bin('mysql_install_db.exe'), [`--datadir=${data}`], { stdio: 'ignore' });
  const server = spawn(bin('mysqld.exe'), ['--no-defaults', `--datadir=${data}`, `--port=${PORT}`, '--lower-case-table-names=2', '--bind-address=127.0.0.1', '--max-allowed-packet=256M'], { stdio: 'ignore' });
  try {
    for (let i = 0; ; i++) {
      try {
        query(local, process.env, 'mysql', 'SELECT 1');
        break;
      } catch (err) {
        if (i > 60) throw err;
        await new Promise((r) => setTimeout(r, 500));
      }
    }
    // The local test server is older: swap newer collation names in a temporary copy only.
    const testCopy = path.join(work, 'restore.sql');
    writeFileSync(testCopy, readFileSync(dumpFile, 'utf8').replace(/utf8mb4_uca1400_\w+/g, 'utf8mb4_unicode_ci'));
    query(local, process.env, 'mysql', 'CREATE DATABASE restore_test CHARACTER SET utf8mb4');
    await new Promise((resolve, reject) => {
      const client = spawn(bin('mysql.exe'), [...local, '--default-character-set=utf8mb4', '--max-allowed-packet=256M', 'restore_test'], { stdio: ['pipe', 'ignore', 'pipe'] });
      let errors = '';
      client.stderr.on('data', (d) => (errors += d));
      client.on('close', (code) => (code === 0 ? resolve() : reject(new Error(errors))));
      createReadStream(testCopy).pipe(client.stdin);
    });
    const lower = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k.toLowerCase(), v]));
    const restored = lower(rowCounts(local, process.env, 'restore_test'));
    const taken = lower(counts);
    const differences = Object.keys({ ...taken, ...restored }).filter((t) => taken[t] !== restored[t]);
    manifest.restoreTest = differences.length ? `row counts differ: ${differences.map((t) => `${t} ${taken[t]}/${restored[t]}`).join(', ')}` : 'passed';
  } finally {
    try {
      execFileSync(bin('mysqladmin.exe'), [...local, 'shutdown'], { stdio: 'ignore' });
    } catch {
      server.kill();
    }
    await new Promise((r) => setTimeout(r, 3000));
    rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 1000 });
  }
  saveManifest();
  console.log(`Restore test: ${manifest.restoreTest}`);
  if (manifest.restoreTest !== 'passed') process.exitCode = 1;
}
