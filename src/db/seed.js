const { randomUUID } = require("node:crypto");
const pool = require("./pool");

async function seed(databasePool = pool) {
  const client = await databasePool.connect();
  try {
    await client.query("BEGIN");
    const taxRates = [
      { name: "GST 5%", rate: "5.00" },
      { name: "GST 12%", rate: "12.00" },
      { name: "GST 18%", rate: "18.00" },
    ];

    for (const taxRate of taxRates) {
      await client.query(
        `INSERT INTO tax_rates (id, name, rate_percent)
         VALUES ($1, $2, $3)
         ON CONFLICT (rate_percent) DO UPDATE SET name = EXCLUDED.name, active = true`,
        [randomUUID(), taxRate.name, taxRate.rate]
      );
    }

    const products = [
      {
        slug: "gujarati-digital-monthly",
        name: "Gujarati Digital Monthly",
        description: "One-month access to the Gujarati digital edition.",
        type: "digital_subscription",
        price: "99.00",
        rate: "18.00",
      },
      {
        slug: "gujarati-weekly-edition",
        name: "Gujarati Weekly Edition",
        description: "A digital issue of the Gujarati weekly edition.",
        type: "digital_issue",
        price: "25.00",
        rate: "5.00",
      },
    ];

    for (const product of products) {
      await client.query(
        `INSERT INTO products (id, name, slug, description, product_type, price, tax_rate_id)
         SELECT $1, $2, $3, $4, $5, $6, tr.id
         FROM tax_rates tr
         WHERE tr.rate_percent = $7
         ON CONFLICT (slug) DO UPDATE SET
           name = EXCLUDED.name,
           description = EXCLUDED.description,
           product_type = EXCLUDED.product_type,
           price = EXCLUDED.price,
           tax_rate_id = EXCLUDED.tax_rate_id,
           active = true,
           updated_at = now()`,
        [
          randomUUID(),
          product.name,
          product.slug,
          product.description,
          product.type,
          product.price,
          product.rate,
        ]
      );
    }

    await client.query("COMMIT");
    console.log("Seed data inserted or updated.");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

if (require.main === module) {
  seed()
    .catch((error) => {
      console.error("Seed failed:", error.message);
      process.exitCode = 1;
    })
    .finally(() => pool.end());
}

module.exports = { seed };
