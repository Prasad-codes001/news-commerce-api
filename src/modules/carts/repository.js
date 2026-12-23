const pool = require("../../db/pool");
const { toCents, fromCents } = require("../../utils/money");

async function ensureActiveCart(userId, database = pool) {
  await database.query(
    `INSERT INTO carts (id, user_id) VALUES (gen_random_uuid(), $1)
     ON CONFLICT (user_id) WHERE status = 'active' DO NOTHING`,
    [userId]
  );
  const result = await database.query(
    "SELECT id FROM carts WHERE user_id = $1 AND status = 'active'",
    [userId]
  );
  return result.rows[0].id;
}

async function getCart(userId) {
  const cartId = await ensureActiveCart(userId);
  const result = await pool.query(
    `SELECT c.id AS cart_id, c.status, ci.id AS item_id, ci.quantity,
            p.id AS product_id, p.name, p.price, tr.rate_percent AS tax_rate_percent,
            (p.price * ci.quantity)::numeric(12, 2) AS line_subtotal
     FROM carts c
     LEFT JOIN cart_items ci ON ci.cart_id = c.id
     LEFT JOIN products p ON p.id = ci.product_id
     LEFT JOIN tax_rates tr ON tr.id = p.tax_rate_id
     WHERE c.id = $1
     ORDER BY ci.created_at`,
    [cartId]
  );
  const rows = result.rows;
  const items = rows.filter((row) => row.item_id).map((row) => ({
    id: row.item_id,
    productId: row.product_id,
    name: row.name,
    quantity: row.quantity,
    unitPrice: row.price,
    taxRatePercent: row.tax_rate_percent,
    lineSubtotal: row.line_subtotal,
  }));
  const subtotal = items.reduce((sum, item) => sum + toCents(item.lineSubtotal), 0);
  return {
    id: cartId,
    status: rows[0].status,
    items,
    subtotal: fromCents(subtotal),
  };
}

async function findActiveProduct(productId, database = pool) {
  const result = await database.query(
    "SELECT id FROM products WHERE id = $1 AND active = true",
    [productId]
  );
  return result.rowCount ? result.rows[0] : null;
}

async function addItem(userId, productId, quantity) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const cartId = await ensureActiveCart(userId, client);
    await client.query("SELECT id FROM carts WHERE id = $1 FOR UPDATE", [cartId]);
    const product = await findActiveProduct(productId, client);
    if (!product) {
      await client.query("ROLLBACK");
      return { productFound: false, added: false };
    }
    const result = await client.query(
      `INSERT INTO cart_items (id, cart_id, product_id, quantity)
       VALUES (gen_random_uuid(), $1, $2, $3)
       ON CONFLICT (cart_id, product_id)
       DO UPDATE SET quantity = cart_items.quantity + EXCLUDED.quantity,
                     updated_at = now()
       WHERE cart_items.quantity + EXCLUDED.quantity <= 99
       RETURNING id`,
      [cartId, productId, quantity]
    );
    await client.query(result.rowCount ? "COMMIT" : "ROLLBACK");
    return { productFound: true, added: result.rowCount > 0 };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function updateItem(userId, itemId, quantity) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const cart = await client.query(
      "SELECT id FROM carts WHERE user_id = $1 AND status = 'active' FOR UPDATE",
      [userId]
    );
    if (!cart.rowCount) {
      await client.query("ROLLBACK");
      return false;
    }
    const result = await client.query(
      "UPDATE cart_items SET quantity = $3, updated_at = now() WHERE cart_id = $1 AND id = $2",
      [cart.rows[0].id, itemId, quantity]
    );
    await client.query("COMMIT");
    return result.rowCount > 0;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function removeItem(userId, itemId) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const cart = await client.query(
      "SELECT id FROM carts WHERE user_id = $1 AND status = 'active' FOR UPDATE",
      [userId]
    );
    if (!cart.rowCount) {
      await client.query("ROLLBACK");
      return false;
    }
    const result = await client.query(
      "DELETE FROM cart_items WHERE cart_id = $1 AND id = $2",
      [cart.rows[0].id, itemId]
    );
    await client.query("COMMIT");
    return result.rowCount > 0;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

module.exports = {
  ensureActiveCart,
  getCart,
  findActiveProduct,
  addItem,
  updateItem,
  removeItem,
};
