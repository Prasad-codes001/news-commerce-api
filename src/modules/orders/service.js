const { randomUUID } = require("node:crypto");
const pool = require("../../db/pool");
const { calculateTax } = require("../../utils/gst");
const { toCents, fromCents } = require("../../utils/money");
const { isIndianStateCode } = require("../../utils/india-state-codes");
const AppError = require("../../utils/app-error");
const { assertOrderTransition } = require("./state-machine");
const repository = require("./repository");

const SELLER_STATE_CODE = process.env.SELLER_STATE_CODE || "GJ";
const SELLER_NAME = process.env.SELLER_NAME || "Gujarati News Portal";
const SELLER_GSTIN = process.env.SELLER_GSTIN || null;
if (!isIndianStateCode(SELLER_STATE_CODE)) {
  throw new Error("SELLER_STATE_CODE must be a valid two-letter Indian state/UT code.");
}

function nextNumber(sequence, year, separator) {
  return `GJ${separator}${year}${separator}${String(sequence).padStart(8, "0")}`;
}

async function checkout(userId) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const cartResult = await client.query(
      `SELECT c.id, u.full_name, u.email, u.state_code
       FROM carts c JOIN users u ON u.id = c.user_id
       WHERE c.user_id = $1 AND c.status = 'active'
       FOR UPDATE OF c`,
      [userId]
    );
    if (!cartResult.rowCount) {
      throw new AppError(400, "EMPTY_CART", "Add products to your cart before checkout.");
    }

    const cart = cartResult.rows[0];
    const itemResult = await client.query(
      `SELECT ci.product_id, ci.quantity, p.name, p.price, tr.rate_percent
       FROM cart_items ci
       JOIN products p ON p.id = ci.product_id AND p.active = true
       JOIN tax_rates tr ON tr.id = p.tax_rate_id AND tr.active = true
       WHERE ci.cart_id = $1
       ORDER BY ci.created_at
       FOR SHARE OF p, tr`,
      [cart.id]
    );
    if (!itemResult.rowCount) {
      throw new AppError(400, "EMPTY_CART", "Add active products to your cart before checkout.");
    }

    const intraState = cart.state_code === SELLER_STATE_CODE;
    const items = itemResult.rows.map((item) => {
      const unitPriceCents = toCents(item.price);
      const taxableCents = unitPriceCents * item.quantity;
      const tax = calculateTax(taxableCents, item.rate_percent, intraState);
      return {
        id: randomUUID(),
        orderId: null,
        productId: item.product_id,
        productName: item.name,
        quantity: item.quantity,
        unitPrice: item.price,
        taxRatePercent: item.rate_percent,
        taxableAmount: tax.taxableAmount,
        cgstAmount: tax.cgstAmount,
        sgstAmount: tax.sgstAmount,
        igstAmount: tax.igstAmount,
        lineTotal: tax.totalAmount,
        taxableCents,
        cgstCents: tax.cgstCents,
        sgstCents: tax.sgstCents,
        igstCents: tax.igstCents,
        totalCents: taxableCents + tax.totalTaxCents,
      };
    });

    const totals = items.reduce((acc, item) => ({
      subtotal: acc.subtotal + item.taxableCents,
      cgst: acc.cgst + item.cgstCents,
      sgst: acc.sgst + item.sgstCents,
      igst: acc.igst + item.igstCents,
      total: acc.total + item.totalCents,
    }), { subtotal: 0, cgst: 0, sgst: 0, igst: 0, total: 0 });

    const orderSequence = await client.query("SELECT nextval('order_number_seq') AS value");
    const year = new Date().getFullYear();
    const orderNumber = nextNumber(orderSequence.rows[0].value, year, "-");
    const orderId = randomUUID();
    const order = await repository.insertOrder(client, {
      id: orderId,
      orderNumber,
      userId,
      billingStateCode: cart.state_code,
      sellerStateCode: SELLER_STATE_CODE,
      subtotal: fromCents(totals.subtotal),
      cgstAmount: fromCents(totals.cgst),
      sgstAmount: fromCents(totals.sgst),
      igstAmount: fromCents(totals.igst),
      totalAmount: fromCents(totals.total),
    });

    for (const item of items) {
      item.orderId = orderId;
      await repository.insertOrderItem(client, item);
    }

    const invoiceSequence = await client.query("SELECT nextval('invoice_number_seq') AS value");
    const invoiceNumber = nextNumber(invoiceSequence.rows[0].value, year, "/");
    const invoiceResult = await client.query(
      `INSERT INTO invoices
         (id, order_id, invoice_number, seller_name, seller_gstin, buyer_name, buyer_email,
          place_of_supply_state, taxable_amount, cgst_amount, sgst_amount, igst_amount, total_amount)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
       RETURNING id, invoice_number, taxable_amount, cgst_amount, sgst_amount, igst_amount, total_amount, issued_at`,
      [
        randomUUID(),
        orderId,
        invoiceNumber,
        SELLER_NAME,
        SELLER_GSTIN,
        cart.full_name,
        cart.email,
        cart.state_code,
        fromCents(totals.subtotal),
        fromCents(totals.cgst),
        fromCents(totals.sgst),
        fromCents(totals.igst),
        fromCents(totals.total),
      ]
    );
    await client.query(
      "INSERT INTO payments (id, order_id, amount) VALUES ($1, $2, $3)",
      [randomUUID(), orderId, order.total_amount]
    );
    await client.query(
      `INSERT INTO order_status_history (id, order_id, from_status, to_status, changed_by, note)
       VALUES ($1, $2, NULL, 'pending', $3, 'Order created from cart')`,
      [randomUUID(), orderId, userId]
    );
    await client.query(
      "UPDATE carts SET status = 'converted', updated_at = now() WHERE id = $1",
      [cart.id]
    );
    await client.query("COMMIT");
    return { order, items, invoice: invoiceResult.rows[0] };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function listOrders(userId, pagination) {
  return repository.listOrders(userId, pagination);
}

async function getOrder(orderId, userId) {
  const order = await repository.getOrder(orderId, userId);
  if (!order) throw new AppError(404, "ORDER_NOT_FOUND", "Order was not found.");
  return order;
}

async function transition(orderId, nextStatus, actor, isAdmin) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query("SELECT * FROM orders WHERE id = $1 FOR UPDATE", [orderId]);
    if (!result.rowCount || (!isAdmin && result.rows[0].user_id !== actor.id)) {
      throw new AppError(404, "ORDER_NOT_FOUND", "Order was not found.");
    }
    const order = result.rows[0];
    if (!isAdmin && nextStatus === "cancelled") {
      const payment = await client.query("SELECT status FROM payments WHERE order_id = $1", [orderId]);
      if (payment.rows[0]?.status !== "pending") {
        throw new AppError(409, "CANNOT_CANCEL_PAID_ORDER", "Paid orders require the refund workflow.");
      }
    }
    assertOrderTransition(order.status, nextStatus);
    await client.query(
      "UPDATE orders SET status = $2, updated_at = now() WHERE id = $1",
      [orderId, nextStatus]
    );
    await client.query(
      `INSERT INTO order_status_history (id, order_id, from_status, to_status, changed_by)
       VALUES ($1, $2, $3, $4, $5)`,
      [randomUUID(), orderId, order.status, nextStatus, actor.id]
    );
    await client.query("COMMIT");
    return { id: order.id, order_number: order.order_number, status: nextStatus };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

module.exports = { checkout, listOrders, getOrder, transition };
