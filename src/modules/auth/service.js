const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const { randomUUID } = require("node:crypto");
const { getJwtSecret } = require("../../config/env");
const AppError = require("../../utils/app-error");
const repository = require("./repository");

function createToken(user) {
  return jwt.sign({ role: user.role }, getJwtSecret(), {
    subject: user.id,
    expiresIn: "1h",
  });
}

async function register(input) {
  const passwordHash = await bcrypt.hash(input.password, 12);
  try {
    const user = await repository.createUser({
      id: randomUUID(),
      fullName: input.fullName.trim(),
      email: input.email.toLowerCase(),
      passwordHash,
      stateCode: input.stateCode,
    });
    return { user, token: createToken(user) };
  } catch (error) {
    if (error.code === "23505") {
      throw new AppError(409, "EMAIL_EXISTS", "An account with this email already exists.");
    }
    throw error;
  }
}

async function login(input) {
  const user = await repository.findUserByEmail(input.email.toLowerCase());
  if (!user || !(await bcrypt.compare(input.password, user.password_hash))) {
    throw new AppError(401, "INVALID_CREDENTIALS", "Email or password is incorrect.");
  }

  return {
    user: {
      id: user.id,
      full_name: user.full_name,
      email: user.email,
      state_code: user.state_code,
      role: user.role,
    },
    token: createToken(user),
  };
}

module.exports = { register, login };
