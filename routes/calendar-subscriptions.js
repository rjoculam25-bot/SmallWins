const express = require('express');
const crypto = require('crypto');
const { pool } = require('../db');
const { requireAuth } = require('../middleware/auth');
const { buildCalendar } = require('../utils/ical');
const { todayKey, addDays } = require('../utils/date');

const router = express.Router();

router.post('/subscription', requireAuth, async (req, res) => {
  const token = crypto.randomBytes(32).toString('base64url');
  const result = await pool.query(
    'INSERT INTO calendar_subscriptions(user_id,token) VALUES($1,$2) RETURNING id,created_at',
    [req.userId,token]
  );
  const feedUrl = `${process.env.APP_URL || ''}/api/calendar/feed/${encodeURIComponent(token)}.ics`;
  res.status(201).json({ id: result.rows[0].id, token, feedUrl });
});

router.delete('/subscription', requireAuth, async (req, res) => {
  await pool.query(
    'UPDATE calendar_subscriptions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL',
    [req.userId]
  );
  res.json({ ok: true });
});

router.get('/subscription', requireAuth, async (req, res) => {
  const result = await pool.query(
    `SELECT id,token,to_char(created_at,'YYYY-MM-DD') AS created_at,last_used_at,revoked_at
       FROM calendar_subscriptions
      WHERE user_id=$1 AND revoked_at IS NULL
      ORDER BY created_at DESC LIMIT 1`,
    [req.userId]
  );
  if (!result.rows.length) return res.json({ subscription: null });
  const base = process.env.APP_URL || '';
  res.json({
    subscription: {
      ...result.rows[0],
      feedUrl: `${base}/api/calendar/feed/${encodeURIComponent(result.rows[0].token)}.ics`,
    },
  });
});

router.get('/feed/:token.ics', async (req, res) => {
  const token = String(req.params.token || '');
  if (!/^[A-Za-z0-9_-]{32,64}$/.test(token)) return res.status(404).json({ error: 'Subscription not found.' });
  const subscription = await pool.query(
    'SELECT id,user_id FROM calendar_subscriptions WHERE token=$1 AND revoked_at IS NULL',
    [token]
  );
  if (!subscription.rows.length) return res.status(404).json({ error: 'Subscription not found.' });
  const start = todayKey();
  const end = addDays(start, 89);
  const items = await pool.query(
    `SELECT id,item_date,title,location,start_time,planned_minutes,status
       FROM schedule_items
      WHERE user_id=$1 AND item_date BETWEEN $2::date AND $3::date
      ORDER BY item_date,start_time NULLS LAST,id`,
    [subscription.rows[0].user_id,start,end]
  );
  await pool.query('UPDATE calendar_subscriptions SET last_used_at=now() WHERE id=$1',[subscription.rows[0].id]);
  res.type('text/calendar; charset=utf-8');
  res.set('Cache-Control', 'no-store');
  res.send(buildCalendar(items.rows, subscription.rows[0].user_id));
});

module.exports = router;
