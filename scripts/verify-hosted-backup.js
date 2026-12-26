require('dotenv').config();

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const backupFile = process.env.BACKUP_FILE;
const liveDatabaseUrl = process.env.DATABASE_URL;
const restoreDatabaseUrl = process.env.RESTORE_DATABASE_URL;

if (!backupFile) throw new Error('Set BACKUP_FILE to a hosted backup dump.');
if (!liveDatabaseUrl) throw new Error('Set DATABASE_URL to the live database whose backup is being tested.');
if (!restoreDatabaseUrl) throw new Error('Set RESTORE_DATABASE_URL to a disposable restore database.');
if (!fs.existsSync(path.resolve(backupFile))) throw new Error(`Backup file not found: ${backupFile}`);

let restoreName;
try {
  restoreName = new URL(restoreDatabaseUrl).pathname.replace(/^\//, '');
} catch {
  throw new Error('RESTORE_DATABASE_URL must be a valid PostgreSQL connection URL.');
}
if (!/(test|restore)/i.test(restoreName)) {
  throw new Error("Refusing to restore: the database name must contain 'test' or 'restore'.");
}

function run(command, args) {
  const result = spawnSync(command, args, {
    env: process.env,
    stdio: 'inherit',
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} exited with status ${result.status}.`);
}

try {
  run(process.platform === 'win32' ? 'pg_restore.exe' : 'pg_restore', [
    `--dbname=${restoreDatabaseUrl}`,
    '--clean',
    '--if-exists',
    '--no-owner',
    '--no-privileges',
    path.resolve(backupFile),
  ]);
  run(process.execPath, ['scripts/verify-restore.js']);
  console.log(JSON.stringify({ ok: true, event: 'hosted_backup_restore_passed' }));
} catch (error) {
  console.error(`Hosted backup verification failed: ${error.message}`);
  process.exitCode = 1;
}
