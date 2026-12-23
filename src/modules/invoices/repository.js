const pool = require("../../db/pool");

async function findInvoice(orderId, userId) {
  const invoice = await pool.query(
    `SELECT i.id, i.invoice_number, i.seller_name, i.seller_gstin,
            i.buyer_name, i.buyer_email, i.place_of_supply_state,
            i.taxable_amount, i.cgst_amount, i.sgst_amount, i.igst_amount,
            i.total_amount, i.issued_at, o.order_number
     FROM invoices i
     JOIN orders o ON o.id = i.order_id
     WHERE i.order_id = $1 AND o.user_id = $2`,
    [orderId, userId]
  );
  if (!invoice.rowCount) return null;
  const items = await pool.query(
    `SELECT product_name, quantity, unit_price, tax_rate_percent, taxable_amount,
            cgst_amount, sgst_amount, igst_amount, line_total
     FROM order_items WHERE order_id = $1 ORDER BY created_at`,
    [orderId]
  );
  return { ...invoice.rows[0], items: items.rows };
}

module.exports = { findInvoice };
