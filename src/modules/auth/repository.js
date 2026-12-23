const pool = require("../../db/pool");

async function findUserByEmail(email, database = pool) {
  const result = await database.query(
    `SELECT id, full_name, email, password_hash, state_code, role
     FROM users WHERE email = $1`,
    [email]
  );
  return result.rows[0] || null;
}

async function createUser(user, database = pool) {
  const result = await database.query(
    `INSERT INTO users (id, full_name, email, password_hash, state_code)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, full_name, email, state_code, role, created_at`,
    [user.id, user.fullName, user.email, user.passwordHash, user.stateCode]
  );
  return result.rows[0];
}

module.exports = { findUserByEmail, createUser };
