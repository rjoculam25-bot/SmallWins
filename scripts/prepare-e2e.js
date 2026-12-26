// Reset and migrate an explicitly disposable PostgreSQL database for Playwright.
require('dotenv').config();

const { Pool } = require('pg');

const databaseUrl = process.env.TEST_DATABASE_URL
  || process.env.E2E_DATABASE_URL
  || 'postgresql://postgres:postgres@127.0.0.1:5432/selfup_test';

let databaseName;
try {
  databaseName = new URL(databaseUrl).pathname.replace(/^\//, '');
} catch {
  console.error('TEST_DATABASE_URL must be a valid PostgreSQL connection URL.');
  process.exit(1);
}

if (!/test/i.test(databaseName)) {
  console.error('Refusing to prepare E2E database: the database name must contain "test".');
  process.exit(1);
}

async function prepare() {
  const pool = new Pool({
    connectionString: databaseUrl,
    ssl: false,
  });
  try {
    await pool.query('DROP SCHEMA IF EXISTS public CASCADE');
    await pool.query('CREATE SCHEMA IF NOT EXISTS public');
  } finally {
    await pool.end();
  }

  process.env.DATABASE_URL = databaseUrl;
  process.env.DATABASE_SSL_MODE = 'disable';
  const { pool: migratePool, migrate } = require('../db');
  try {
    await migrate();
  } finally {
    await migratePool.end();
  }
}

prepare().catch((error) => {
  console.error(`E2E database preparation failed: ${error.message}`);
  process.exit(1);
});
