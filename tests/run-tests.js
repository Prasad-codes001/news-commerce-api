const { spawnSync } = require("node:child_process");
const { Pool } = require("pg");

async function prepareTestSchema() {
  const schemaName = "guj_news_test";
  const bootstrapPool = new Pool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 5432),
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
  });
  try {
    await bootstrapPool.query(`CREATE SCHEMA IF NOT EXISTS ${schemaName}`);
  } finally {
    await bootstrapPool.end();
  }

  process.env.DB_SCHEMA = schemaName;
  const pool = require("../src/db/pool");
  try {
    const { runMigrations } = require("../src/db/migrate");
    const { seed } = require("../src/db/seed");
    await runMigrations(pool);
    await seed(pool);
  } finally {
    await pool.end();
  }
}

async function main() {
  await prepareTestSchema();
  const result = spawnSync(process.execPath, ["--test"], {
    cwd: process.cwd(),
    env: { ...process.env, NODE_ENV: "test", DB_SCHEMA: "guj_news_test" },
    stdio: "inherit",
  });
  if (result.error) throw result.error;
  process.exitCode = result.status === null ? 1 : result.status;
}

main().catch((error) => {
  console.error("Test setup failed:", error.message);
  process.exitCode = 1;
});
