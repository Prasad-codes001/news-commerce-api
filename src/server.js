const app = require("./app");
const pool = require("./db/pool");
const { getJwtSecret } = require("./config/env");

const PORT = process.env.PORT || 3000;

if (!process.env.DB_HOST || !process.env.DB_NAME || !process.env.DB_USER || !process.env.DB_PASSWORD) {
  throw new Error("DB_HOST, DB_NAME, DB_USER, and DB_PASSWORD must be set in .env.");
}
getJwtSecret();

const server = app.listen(PORT, () => {
  console.log(`Server listening on port ${PORT}`);
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    server.close(async () => {
      await pool.end();
      process.exit(0);
    });
  });
}
