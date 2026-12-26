const express = require('express');
const { pool } = require('../db');
const { requireAuth } = require('../middleware/auth');
const { todayKey, parseDateKey, toDateKey } = require('../utils/date');
const { ensureRecurring } = require('../utils/recurring');

const router = express.Router();
router.use(requireAuth);
const TASK_AREAS = new Set(['personal', 'work', 'business', 'health', 'learning', 'home']);

// GET /api/tasks?date=2026-09-15
router.get('/', async (req, res) => {
  const date = req.query.date || todayKey();
  await ensureRecurring(req.userId, date);
  const existing = await pool.query(
    'SELECT task_date, period FROM tasks WHERE id=$1 AND user_id=$2',
    [req.params.id, req.userId]
  );
  if (!existing.rows.length) return res.status(404).json({ error: 'Task not found.' });
  const targetDate = taskDate ?? existing.rows[0].task_date;
  const targetPeriod = req.body.period ?? existing.rows[0].period;
  if (String(targetDate).slice(0, 10) < todayKey()) {
    return res.status(400).json({ error: 'Previous-day tasks can no longer be changed or added.' });
  }
  if (String(targetDate).slice(0, 10) === todayKey() && targetPeriod === 'AM' && new Date().getHours() >= 12) {
    return res.status(400).json({ error: 'Morning tasks are no longer available for today.' });
  }
  const result = await pool.query(
    `SELECT tasks.id, tasks.user_id, tasks.task_date, tasks.period, tasks.title, tasks.area,
            tasks.done, tasks.points, to_char(tasks.scheduled_time, 'HH24:MI') AS scheduled_time
       FROM tasks
      WHERE user_id = $1 AND task_date = $2
      ORDER BY tasks.period, tasks.scheduled_time NULLS LAST, tasks.id`,
    [req.userId, date]
  );
  res.json(result.rows);
});

router.post('/', async (req, res) => {
  const { task_date, period, title, points, area = 'personal', scheduled_time } = req.body;
  if (!task_date || !period || !title) {
    return res.status(400).json({ error: 'Date, period (AM/PM), and title are required.' });
  }
  if (!TASK_AREAS.has(area)) return res.status(400).json({ error: 'Choose a valid task area.' });
  if (typeof task_date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(task_date)
    || toDateKey(parseDateKey(task_date)) !== task_date) {
    return res.status(400).json({ error: 'Choose a valid task date.' });
  }
  if (task_date < todayKey()) {
    return res.status(400).json({ error: 'Tasks cannot be added to a previous day.' });
  }
  if (task_date === todayKey()) {
    const currentHour = new Date().getHours();
    if (period === 'AM' && currentHour >= 12) {
      return res.status(400).json({ error: 'Morning tasks are no longer available for today.' });
    }
  }
  if (scheduled_time !== undefined && scheduled_time !== null && scheduled_time !== ''
    && !/^([01]\d|2[0-3]):[0-5]\d$/.test(scheduled_time)) {
    return res.status(400).json({ error: 'Choose a valid task time in HH:MM format.' });
  }
  const result = await pool.query(
    `INSERT INTO tasks (user_id, task_date, period, title, points, area, scheduled_time)
     SELECT $1, $2, $3, $4, COALESCE($5, 10), $6, $7::time
     WHERE NOT EXISTS (
       SELECT 1 FROM tasks
        WHERE user_id = $1
          AND task_date = $2::date
          AND period = $3
          AND title = $4
          AND area = $6
          AND scheduled_time IS NOT DISTINCT FROM $7::time
     )
     RETURNING id, user_id, task_date, period, title, area, done, points,
               to_char(scheduled_time, 'HH24:MI') AS scheduled_time`,
    [req.userId, task_date, period, title, points, area, scheduled_time || null]
  );
  if (result.rows.length) return res.status(201).json(result.rows[0]);
  const existing = await pool.query(
    `SELECT id, user_id, task_date, period, title, area, done, points,
            to_char(scheduled_time, 'HH24:MI') AS scheduled_time
       FROM tasks
      WHERE user_id=$1 AND task_date=$2::date AND period=$3 AND title=$4
        AND area=$5 AND scheduled_time IS NOT DISTINCT FROM $6::time
      LIMIT 1`,
    [req.userId, task_date, period, title, area, scheduled_time || null]
  );
  res.status(200).json(existing.rows[0] || { queued: false, duplicate: true });
});

router.patch('/:id', async (req, res) => {
  const { task_date: taskDate, title, done, points, area, scheduled_time: scheduledTime } = req.body;
  if (taskDate !== undefined && (typeof taskDate !== 'string'
    || !/^\d{4}-\d{2}-\d{2}$/.test(taskDate) || toDateKey(parseDateKey(taskDate)) !== taskDate)) {
    return res.status(400).json({ error: 'Provide a valid task date.' });
  }
  if (taskDate !== undefined && taskDate < todayKey()) {
    return res.status(400).json({ error: 'Tasks cannot be moved to a previous day.' });
  }
  if (area !== undefined && !TASK_AREAS.has(area)) return res.status(400).json({ error: 'Choose a valid task area.' });
  if (scheduledTime !== undefined && scheduledTime !== null && scheduledTime !== ''
    && !/^([01]\d|2[0-3]):[0-5]\d$/.test(scheduledTime)) {
    return res.status(400).json({ error: 'Choose a valid task time in HH:MM format.' });
  }
  const result = await pool.query(
    `UPDATE tasks SET
       task_date = COALESCE($1::date, task_date),
       title = COALESCE($2, title),
       done = COALESCE($3, done),
       points = COALESCE($4, points),
       area = COALESCE($5, area),
       scheduled_time = CASE WHEN $8::boolean THEN $9::time ELSE scheduled_time END
     WHERE id = $6 AND user_id = $7
     RETURNING id, user_id, task_date, period, title, area, done, points,
               to_char(scheduled_time, 'HH24:MI') AS scheduled_time`,
    [taskDate, title, done, points, area, req.params.id, req.userId,
     scheduledTime !== undefined, scheduledTime || null]
  );
  if (!result.rows.length) return res.status(404).json({ error: 'Task not found.' });
  res.json(result.rows[0]);
});

router.delete('/:id', async (req, res) => {
  await pool.query('DELETE FROM tasks WHERE id = $1 AND user_id = $2', [req.params.id, req.userId]);
  res.status(204).end();
});

module.exports = router;
