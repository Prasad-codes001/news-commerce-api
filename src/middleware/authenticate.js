const jwt = require("jsonwebtoken");
const { getJwtSecret } = require("../config/env");
const AppError = require("../utils/app-error");

function authenticate(req, _res, next) {
  const authorization = req.get("authorization") || "";
  const [scheme, token] = authorization.split(" ");
  if (scheme !== "Bearer" || !token) {
    return next(new AppError(401, "UNAUTHORIZED", "A bearer token is required."));
  }

  try {
    const payload = jwt.verify(token, getJwtSecret());
    if (!payload.sub || !payload.role) {
      throw new Error("Token is missing required claims.");
    }
    req.user = { id: payload.sub, role: payload.role };
    return next();
  } catch (_error) {
    return next(new AppError(401, "INVALID_TOKEN", "The bearer token is invalid or expired."));
  }
}

module.exports = authenticate;
