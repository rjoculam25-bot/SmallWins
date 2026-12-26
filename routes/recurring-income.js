const express = require('express');
const { pool } = require('../db');
const { requireAuth } = require('../middleware/auth');
const { isDateKey, monthStart } = require('../utils/monthly-cashflow');

const router = express.Router();
router.use(requireAuth);

router.get('/', async (req, res) => {
  const result = await pool.query(
    `SELECT id, title, category, amount, due_day, status,
            to_char(start_month, 'YYYY-MM-DD') AS start_month
       FROM recurring_income WHERE user_id=$1 ORDER BY due_day, title`,
    [req.userId]
  );
  res.json({ income: result.rows });
});

router.post('/', async (req, res) => {
  const { title, category = 'Income', amount, due_day, status = 'active', start_month } = req.body || {};
  const value = Number(amount);
  if (!title || !String(title).trim() || !Number.isFinite(value) || value <= 0
    || !Number.isInteger(Number(due_day)) || Number(due_day) < 1 || Number(due_day) > 31
    || !['active', 'paused', 'finished'].includes(status)
    || (start_month && !isDateKey(start_month))) {
    return res.status(400).json({ error: 'Provide a title, positive amount, valid due day, status, and optional start month.' });
  }
  const month = start_month ? monthStart(start_month) : monthStart(new Date().toISOString().slice(0, 10));
  const result = await pool.query(
    `INSERT INTO recurring_income (user_id,title,category,amount,due_day,status,start_month)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id,title,category,amount,due_day,status,to_char(start_month,'YYYY-MM-DD') AS start_month`,
    [req.userId, String(title).trim().slice(0, 140), String(category).trim().slice(0, 60) || 'Income', value, Number(due_day), status, month]
  );
  res.status(201).json(result.rows[0]);
});

router.patch('/:id', async (req, res) => {
  const { title, category, amount, due_day, status, start_month } = req.body || {};
  if (amount !== undefined && (!Number.isFinite(Number(amount)) || Number(amount) <= 0)) {
    return res.status(400).json({ error: 'Amount must be positive.' });
  }
  if (due_day !== undefined && (!Number.isInteger(Number(due_day)) || Number(due_day) < 1 || Number(due_day) > 31)) {
    return res.status(400).json({ error: 'Due day must be between 1 and 31.' });
  }
  if (status !== undefined && !['active', 'paused', 'finished'].includes(status)) {
    return res.status(400).json({ error: 'Invalid income status.' });
  }
  if (start_month !== undefined && !isDateKey(start_month)) {
    return res.status(400).json({ error: 'Invalid start month.' });
  }
  const result = await pool.query(
    `UPDATE recurring_income SET
       title=COALESCE($2,title),
       category=COALESCE($3,category),
       amount=COALESCE($4,amount),
       due_day=COALESCE($5,due_day),
       status=COALESCE($6,status),
       start_month=COALESCE($7,start_month),
       updated_at=now()
     WHERE id=$1 AND user_id=$8
     RETURNING id,title,category,amount,due_day,status,to_char(start_month,'YYYY-MM-DD') AS start_month`,
    [req.params.id,
     title && String(title).trim() ? String(title).trim().slice(0, 140) : null,
     category && String(category).trim() ? String(category).trim().slice(0, 60) : null,
     amount === undefined ? null : Number(amount),
     due_day === undefined ? null : Number(due_day),
     status || null,
     start_month ? monthStart(start_month) : null,
     req.userId]
  );
  if (!result.rows.length) return res.status(404).json({ error: 'Recurring income not found.' });
  res.json(result.rows[0]);
});

router.delete('/:id', async (req, res) => {
  const result = await pool.query('DELETE FROM recurring_income WHERE id=$1 AND user_id=$2', [req.params.id, req.userId]);
  if (!result.rowCount) return res.status(404).json({ error: 'Recurring income not found.' });
  res.status(204).end();
});

module.exports = router;
