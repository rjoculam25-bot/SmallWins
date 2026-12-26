const { pool } = require('../db');

async function recordAccountAudit(req, action, metadata = {}) {
  try {
    await pool.query(
      `INSERT INTO account_audit(user_id,action,ip_address,user_agent,metadata)
       VALUES($1,$2,$3,$4,$5::jsonb)`,
      [
        req && req.userId ? req.userId : null,
        String(action).slice(0, 80),
        req && req.ip ? String(req.ip).slice(0, 80) : null,
        req && req.get ? String(req.get('user-agent') || '').slice(0, 250) : null,
        JSON.stringify(metadata || {}),
      ]
    );
  } catch (error) {
    // Audit storage must never prevent account safety actions or login from completing.
  }
}

module.exports = { recordAccountAudit };
