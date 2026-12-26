const express = require('express');
const { pool } = require('../db');
const { requireAuth } = require('../middleware/auth');
const { todayKey } = require('../utils/date');

const router = express.Router();
router.use(requireAuth);
const TASK_AREAS = new Set(['personal', 'work', 'business', 'health', 'learning', 'home']);

router.get('/', async (req, res) => {
  const r = await pool.query('SELECT * FROM recurring_tasks WHERE user_id = $1 ORDER BY id', [req.userId]);
  res.json(r.rows);
});

router.post('/', async (req, res) => {
  const { title, period, points, weekdays, start_date, area = 'personal', scheduled_time } = req.body;
  const days = Array.isArray(weekdays) ? [...new Set(weekdays.map(Number))].filter((d) => d >= 0 && d <= 6) : [0, 1, 2, 3, 4, 5, 6];
  if (!title || !String(title).trim() || !['AM', 'PM'].includes(period) || !days.length || !TASK_AREAS.has(area)) {
    return res.status(400).json({ error: 'A title, a period (AM/PM) and at least one weekday are required.' });
  }
  const pts = Math.min(100, Math.max(1, Number(points) || 10));
  if (start_date && /^\d{4}-\d{2}-\d{2}$/.test(start_date) && start_date < todayKey()) {
    return res.status(400).json({ error: 'Repeating tasks cannot start on a previous day.' });
  }
  if (scheduled_time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(scheduled_time)) {
    return res.status(400).json({ error: 'Choose a valid task time in HH:MM format.' });
  }
  const r = await pool.query(
    `INSERT INTO recurring_tasks (user_id, title, period, points, weekdays, start_date, area, scheduled_time)
     VALUES ($1,$2,$3,$4,$5,COALESCE($6::date, $7::date),$8,$9::time)
     RETURNING *, to_char(scheduled_time, 'HH24:MI') AS scheduled_time`,
    [req.userId, String(title).trim().slice(0, 140), period, pts, days, start_date || null, todayKey(), area, scheduled_time || null]
  );
  res.status(201).json(r.rows[0]);
});

router.delete('/:id', async (req, res) => {
  await pool.query('DELETE FROM recurring_tasks WHERE id = $1 AND user_id = $2', [req.params.id, req.userId]);
  res.status(204).end();
});

module.exports = router;
