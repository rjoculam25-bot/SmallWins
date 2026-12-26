const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');

process.env.DATABASE_URL ||= 'postgres://test:test@127.0.0.1:5432/selfup_test';
process.env.JWT_SECRET ||= 'context-categories-test-secret';

const { pool } = require('../db');
const tasksRouter = require('../routes/tasks');
const moneyRouter = require('../routes/money');

test('task area and money scope are validated and persisted', async () => {
  const calls = [];
  const originalQuery = pool.query;
  pool.query = async (sql, params = []) => {
    calls.push({ sql, params });
    if (sql.includes('SELECT token_version')) return { rows: [{ token_version: 0 }] };
    if (sql.startsWith('INSERT INTO tasks')) return { rows: [{ area: params[5] }] };
    if (sql.startsWith('UPDATE tasks')) return { rows: [{ area: params[4] }] };
    if (sql.startsWith('INSERT INTO expenses')) return { rows: [{ scope: params[4] }] };
    if (sql.startsWith('INSERT INTO recurring_bills')) {
      return { rows: [{ id: 5, title: params[2], category: params[3], scope: params[4], amount: params[5], due_day: params[6], status: params[7] || 'inactive', start_month: '2026-01-01' }] };
    }
    throw new Error(`Unexpected query: ${sql}`);
  };
  const app = express();
  app.use(express.json());
  app.use('/api/tasks', tasksRouter);
  app.use('/api/money', moneyRouter);
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const token = jwt.sign({ userId: 42, tokenVersion: 0 }, process.env.JWT_SECRET);
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  const url = `http://127.0.0.1:${server.address().port}/api`;
  try {
    const task = await fetch(`${url}/tasks`, {
      method: 'POST', headers,
      body: JSON.stringify({ task_date: '2026-11-11', period: 'AM', title: 'Plan launch', area: 'business' }),
    });
    assert.equal(task.status, 201);
    assert.deepEqual(await task.json(), { area: 'business' });
    const invalidTask = await fetch(`${url}/tasks`, {
      method: 'POST', headers,
      body: JSON.stringify({ task_date: '2026-11-11', period: 'AM', title: 'Invalid', area: 'unknown' }),
    });
    assert.equal(invalidTask.status, 400);

    const expense = await fetch(`${url}/money`, {
      method: 'POST', headers,
      body: JSON.stringify({ expense_date: '2026-11-11', title: 'Office supplies', amount: 25, scope: 'business' }),
    });
    assert.equal(expense.status, 201);
    assert.deepEqual(await expense.json(), { scope: 'business' });
    const invalidExpense = await fetch(`${url}/money`, {
      method: 'POST', headers,
      body: JSON.stringify({ expense_date: '2026-11-11', title: 'Invalid', amount: 25, scope: 'shared' }),
    });
    assert.equal(invalidExpense.status, 400);

    const bill = await fetch(`${url}/money/bills`, {
      method: 'POST', headers,
      body: JSON.stringify({ title: 'Studio internet', amount: 100, due_day: 15, scope: 'business', status: 'inactive' }),
    });
    assert.equal(bill.status, 201);
    assert.equal((await bill.json()).scope, 'business');
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    pool.query = originalQuery;
  }
  assert.equal(calls.filter(({ sql }) => sql.startsWith('INSERT INTO tasks')).length, 1);
  assert.equal(calls.filter(({ sql }) => sql.startsWith('INSERT INTO expenses')).length, 1);
});
