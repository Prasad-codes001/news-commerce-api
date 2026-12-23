const pool = require("../../db/pool");

async function listProducts({ limit, offset }) {
  const [items, count] = await Promise.all([
    pool.query(
      `SELECT p.id, p.name, p.slug, p.description, p.product_type, p.price,
              tr.rate_percent AS tax_rate_percent
       FROM products p
       JOIN tax_rates tr ON tr.id = p.tax_rate_id
       WHERE p.active = true
       ORDER BY p.name
       LIMIT $1 OFFSET $2`,
      [limit, offset]
    ),
    pool.query("SELECT count(*)::integer AS total FROM products WHERE active = true"),
  ]);
  return { items: items.rows, total: count.rows[0].total };
}

async function findProduct(id) {
  const result = await pool.query(
    `SELECT p.id, p.name, p.slug, p.description, p.product_type, p.price,
            tr.rate_percent AS tax_rate_percent
     FROM products p
     JOIN tax_rates tr ON tr.id = p.tax_rate_id
     WHERE p.id = $1 AND p.active = true`,
    [id]
  );
  return result.rows[0] || null;
}

module.exports = { listProducts, findProduct };
