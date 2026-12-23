const pool = require("../../db/pool");

async function listOrders(userId, { limit, offset }) {
  const result = await pool.query(
    `SELECT id, order_number, status, subtotal, cgst_amount, sgst_amount,
            igst_amount, total_amount, created_at
     FROM orders WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2 OFFSET $3`,
    [userId, limit, offset]
  );
  return result.rows;
}

async function getOrder(orderId, userId) {
  const order = await pool.query(
    `SELECT id, order_number, status, billing_state_code, seller_state_code,
            subtotal, cgst_amount, sgst_amount, igst_amount, total_amount, created_at
     FROM orders WHERE id = $1 AND user_id = $2`,
    [orderId, userId]
  );
  if (!order.rowCount) return null;
  const items = await pool.query(
    `SELECT product_name, quantity, unit_price, tax_rate_percent, taxable_amount,
            cgst_amount, sgst_amount, igst_amount, line_total
     FROM order_items WHERE order_id = $1 ORDER BY created_at`,
    [orderId]
  );
  return { ...order.rows[0], items: items.rows };
}

async function insertOrder(client, order) {
  const result = await client.query(
    `INSERT INTO orders
       (id, order_number, user_id, status, billing_state_code, seller_state_code,
        subtotal, cgst_amount, sgst_amount, igst_amount, total_amount)
     VALUES ($1, $2, $3, 'pending', $4, $5, $6, $7, $8, $9, $10)
     RETURNING *`,
    [
      order.id,
      order.orderNumber,
      order.userId,
      order.billingStateCode,
      order.sellerStateCode,
      order.subtotal,
      order.cgstAmount,
      order.sgstAmount,
      order.igstAmount,
      order.totalAmount,
    ]
  );
  return result.rows[0];
}

async function insertOrderItem(client, item) {
  await client.query(
    `INSERT INTO order_items
       (id, order_id, product_id, product_name, quantity, unit_price,
        tax_rate_percent, taxable_amount, cgst_amount, sgst_amount, igst_amount, line_total)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
    [
      item.id,
      item.orderId,
      item.productId,
      item.productName,
      item.quantity,
      item.unitPrice,
      item.taxRatePercent,
      item.taxableAmount,
      item.cgstAmount,
      item.sgstAmount,
      item.igstAmount,
      item.lineTotal,
    ]
  );
}

module.exports = { listOrders, getOrder, insertOrder, insertOrderItem };
