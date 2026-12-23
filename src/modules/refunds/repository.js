const pool = require("../../db/pool");

async function listForUser(userId) {
  const result = await pool.query(
    `SELECT r.id, r.order_id, o.order_number, r.amount, r.reason, r.status,
            r.requested_at, r.resolved_at, r.processed_at, r.external_reference
     FROM refunds r JOIN orders o ON o.id = r.order_id
     WHERE o.user_id = $1 ORDER BY r.requested_at DESC`,
    [userId]
  );
  return result.rows;
}

module.exports = { listForUser };
