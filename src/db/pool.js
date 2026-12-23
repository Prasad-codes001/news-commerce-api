const { Pool } = require("pg");

const schema = process.env.DB_SCHEMA;
if (schema && !/^[a-z_][a-z0-9_]*$/i.test(schema)) {
  throw new Error("DB_SCHEMA must be a valid PostgreSQL schema identifier.");
}

const pool = new Pool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 5432),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  ...(schema ? { options: `-c search_path=${schema},public` } : {}),
});

module.exports = pool;