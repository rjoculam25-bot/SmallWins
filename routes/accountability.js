const express = require('express');
const crypto = require('crypto');
const { pool } = require('../db');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth);

router.get('/', async (req, res) => {
  const result = await pool.query(
    `SELECT g.id,g.name,g.invite_code,g.owner_id,
            COUNT(m.user_id)::int AS member_count
       FROM accountability_groups g
       JOIN accountability_members m ON m.group_id=g.id
      WHERE g.id IN (
        SELECT group_id FROM accountability_members WHERE user_id=$1
      )
      GROUP BY g.id,g.name,g.invite_code,g.owner_id
      ORDER BY g.created_at DESC`,
    [req.userId]
  );
  const groups = [];
  for (const group of result.rows) {
    const recent = await pool.query(
      `SELECT u.name,u.username,s.share_date,s.score,s.streak,s.wins_count,s.rating
         FROM accountability_shares s
         JOIN users u ON u.id=s.user_id
        WHERE s.group_id=$1 AND s.share_date >= CURRENT_DATE-interval '7 days'
        ORDER BY s.share_date DESC,u.name`,
      [group.id]
    );
    groups.push({ ...group, recent: recent.rows });
  }
  res.json({ groups });
});

router.post('/', async (req, res) => {
  const name = String(req.body?.name || '').trim().slice(0, 60);
  if (!name) return res.status(400).json({ error: 'A group name is required.' });
  const invite = crypto.randomBytes(5).toString('base64url');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const created = await client.query(
      'INSERT INTO accountability_groups(owner_id,name,invite_code) VALUES($1,$2,$3) RETURNING id,name,invite_code,owner_id',
      [req.userId,name,invite]
    );
    await client.query(
      "INSERT INTO accountability_members(group_id,user_id,role) VALUES($1,$2,'owner')",
      [created.rows[0].id,req.userId]
    );
    await client.query('COMMIT');
    res.status(201).json(created.rows[0]);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
});

router.post('/join', async (req, res) => {
  const code = String(req.body?.invite_code || '').trim().slice(0, 32);
  if (!code) return res.status(400).json({ error: 'Invite code is required.' });
  const group = await pool.query('SELECT id,name,invite_code FROM accountability_groups WHERE invite_code=$1',[code]);
  if (!group.rows.length) return res.status(404).json({ error: 'Invite code not found.' });
  await pool.query(
    "INSERT INTO accountability_members(group_id,user_id,role) VALUES($1,$2,'member') ON CONFLICT DO NOTHING",
    [group.rows[0].id,req.userId]
  );
  res.json(group.rows[0]);
});

router.post('/:id/share', async (req, res) => {
  const member = await pool.query('SELECT 1 FROM accountability_members WHERE group_id=$1 AND user_id=$2',[req.params.id,req.userId]);
  if (!member.rows.length) return res.status(403).json({ error: 'You are not a member of this group.' });
  const shareDate = req.body?.share_date;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(shareDate || ''))) return res.status(400).json({ error: 'A valid share date is required.' });
  const score = req.body?.score == null ? null : Number(req.body.score);
  const streak = Number.isSafeInteger(req.body?.streak) ? req.body.streak : 0;
  const winsCount = Number.isSafeInteger(req.body?.wins_count) ? req.body.wins_count : 0;
  if (score !== null && (!Number.isFinite(score) || score < 0 || score > 100)) return res.status(400).json({ error: 'Invalid score.' });
  await pool.query(
    `INSERT INTO accountability_shares(group_id,user_id,share_date,score,streak,wins_count,rating)
     VALUES($1,$2,$3,$4,$5,$6,$7)
     ON CONFLICT(group_id,user_id,share_date) DO UPDATE SET
       score=EXCLUDED.score,streak=EXCLUDED.streak,wins_count=EXCLUDED.wins_count,rating=EXCLUDED.rating,updated_at=now()`,
    [req.params.id,req.userId,shareDate,score,Math.max(0,streak),Math.max(0,winsCount),
     typeof req.body?.rating === 'string' ? req.body.rating.slice(0,40) : null]
  );
  res.status(201).json({ ok: true });
});

module.exports = router;
