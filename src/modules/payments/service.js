const { randomUUID } = require("node:crypto");
const pool = require("../../db/pool");
const AppError = require("../../utils/app-error");

async function simulatePayment(orderId, userId) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query(
      `SELECT o.id, o.order_number, o.status AS order_status, o.user_id,
              p.id AS payment_id, p.status AS payment_status, p.provider
       FROM orders o
       JOIN payments p ON p.order_id = o.id
       WHERE o.id = $1
       FOR UPDATE OF o, p`,
      [orderId]
    );
    if (!result.rowCount || result.rows[0].user_id !== userId) {
      throw new AppError(404, "ORDER_NOT_FOUND", "Order was not found.");
    }
    const payment = result.rows[0];
    if (payment.order_status !== "pending" || payment.payment_status !== "pending") {
      throw new AppError(409, "PAYMENT_NOT_PENDING", "Only pending orders can use simulated payment.");
    }

    const reference = `SIM-${randomUUID()}`;
    await client.query(
      `UPDATE payments SET status = 'succeeded', provider = 'simulated',
                           provider_reference = $2, updated_at = now()
       WHERE id = $1`,
      [payment.payment_id, reference]
    );
    await client.query(
      "UPDATE orders SET status = 'confirmed', updated_at = now() WHERE id = $1",
      [orderId]
    );
    await client.query(
      `INSERT INTO order_status_history (id, order_id, from_status, to_status, changed_by, note)
       VALUES ($1, $2, 'pending', 'confirmed', $3, 'Simulated payment recorded; no gateway was contacted')`,
      [randomUUID(), orderId, userId]
    );
    await client.query("COMMIT");
    return { orderId, paymentStatus: "succeeded", provider: "simulated", reference };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function getPayment(orderId, userId) {
  const result = await pool.query(
    `SELECT p.id, p.order_id, p.provider, p.status, p.amount, p.refunded_amount,
            p.provider_reference, p.created_at
     FROM payments p JOIN orders o ON o.id = p.order_id
     WHERE p.order_id = $1 AND o.user_id = $2`,
    [orderId, userId]
  );
  if (!result.rowCount) {
    throw new AppError(404, "PAYMENT_NOT_FOUND", "Payment was not found.");
  }
  return result.rows[0];
}

module.exports = { simulatePayment, getPayment };
