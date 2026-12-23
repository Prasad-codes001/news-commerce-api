const { randomUUID } = require("node:crypto");
const pool = require("../../db/pool");
const { toCents, fromCents } = require("../../utils/money");
const AppError = require("../../utils/app-error");

async function requestRefund(orderId, userId, input) {
  const amountCents = toCents(input.amount);
  if (amountCents <= 0) {
    throw new AppError(400, "INVALID_REFUND_AMOUNT", "Refund amount must be greater than zero.");
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query(
      `SELECT o.id, o.user_id, p.id AS payment_id, p.status AS payment_status, p.amount
       FROM orders o JOIN payments p ON p.order_id = o.id
       WHERE o.id = $1 FOR UPDATE OF o, p`,
      [orderId]
    );
    if (!result.rowCount || result.rows[0].user_id !== userId) {
      throw new AppError(404, "ORDER_NOT_FOUND", "Order was not found.");
    }
    const payment = result.rows[0];
    if (!["succeeded", "partially_refunded"].includes(payment.payment_status)) {
      throw new AppError(409, "PAYMENT_NOT_REFUNDABLE", "Only successfully paid orders can be refunded.");
    }

    const reservedResult = await client.query(
      `SELECT COALESCE(SUM(amount), 0)::numeric(12, 2) AS reserved
       FROM refunds WHERE payment_id = $1 AND status IN ('requested', 'approved', 'processed')`,
      [payment.payment_id]
    );
    const remainingCents = toCents(payment.amount) - toCents(reservedResult.rows[0].reserved);
    if (amountCents > remainingCents) {
      throw new AppError(409, "REFUND_LIMIT_EXCEEDED", "Refund exceeds the remaining refundable balance.");
    }

    const refund = await client.query(
      `INSERT INTO refunds (id, order_id, payment_id, amount, reason)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, order_id, amount, reason, status, requested_at`,
      [randomUUID(), orderId, payment.payment_id, fromCents(amountCents), input.reason.trim()]
    );
    await client.query("COMMIT");
    return refund.rows[0];
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function reviewRefund(refundId, actorId, input) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query(
      "SELECT id, status FROM refunds WHERE id = $1 FOR UPDATE",
      [refundId]
    );
    if (!result.rowCount) throw new AppError(404, "REFUND_NOT_FOUND", "Refund was not found.");
    if (result.rows[0].status !== "requested") {
      throw new AppError(409, "REFUND_ALREADY_REVIEWED", "Only requested refunds can be reviewed.");
    }

    const updated = await client.query(
      `UPDATE refunds SET status = $2, resolution_note = $3, resolved_by = $4, resolved_at = now()
       WHERE id = $1
       RETURNING id, order_id, amount, status, resolution_note, resolved_at`,
      [refundId, input.decision, input.note || null, actorId]
    );
    await client.query("COMMIT");
    return updated.rows[0];
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function recordManualRefund(refundId, actorId, externalReference) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query(
      `SELECT r.id, r.order_id, r.payment_id, r.amount, r.status,
              p.amount AS payment_amount, p.refunded_amount, o.status AS order_status
       FROM refunds r
       JOIN payments p ON p.id = r.payment_id
       JOIN orders o ON o.id = r.order_id
       WHERE r.id = $1
       FOR UPDATE OF r, p, o`,
      [refundId]
    );
    if (!result.rowCount) throw new AppError(404, "REFUND_NOT_FOUND", "Refund was not found.");
    const refund = result.rows[0];
    if (refund.status !== "approved") {
      throw new AppError(409, "REFUND_NOT_APPROVED", "Only approved refunds can be recorded as paid.");
    }
    const newRefundedCents = toCents(refund.refunded_amount) + toCents(refund.amount);
    const paymentCents = toCents(refund.payment_amount);
    if (newRefundedCents > paymentCents) {
      throw new AppError(409, "REFUND_LIMIT_EXCEEDED", "Refund exceeds the payment balance.");
    }

    await client.query(
      `UPDATE refunds SET status = 'processed', external_reference = $2, processed_at = now()
       WHERE id = $1`,
      [refundId, externalReference.trim()]
    );
    const paymentStatus = newRefundedCents === paymentCents ? "refunded" : "partially_refunded";
    await client.query(
      `UPDATE payments SET refunded_amount = $2, status = $3, updated_at = now()
       WHERE id = $1`,
      [refund.payment_id, fromCents(newRefundedCents), paymentStatus]
    );
    const orderStatus = paymentStatus === "refunded" ? "refunded" : "partially_refunded";
    const orderResult = await client.query(
      `UPDATE orders SET status = $2, updated_at = now()
       WHERE id = $1 RETURNING status`,
      [refund.order_id, orderStatus]
    );
    await client.query(
      `INSERT INTO order_status_history (id, order_id, from_status, to_status, changed_by, note)
       VALUES ($1, $2, $3, $4, $5, 'Manual refund recorded after external transfer')`,
      [randomUUID(), refund.order_id, refund.order_status, orderResult.rows[0].status, actorId]
    );
    await client.query("COMMIT");
    return {
      id: refund.id,
      orderId: refund.order_id,
      amount: refund.amount,
      status: "processed",
      paymentStatus,
      orderStatus,
      externalReference: externalReference.trim(),
    };
  } catch (error) {
    await client.query("ROLLBACK");
    if (error.code === "23505") {
      throw new AppError(409, "DUPLICATE_REFUND_REFERENCE", "That external reference is already recorded.");
    }
    throw error;
  } finally {
    client.release();
  }
}

module.exports = { requestRefund, reviewRefund, recordManualRefund };
