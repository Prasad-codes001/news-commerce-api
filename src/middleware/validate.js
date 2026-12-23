const AppError = require("../utils/app-error");

function validate(schema, property = "body") {
  return function validateRequest(req, _res, next) {
    const result = schema.safeParse(req[property]);
    if (!result.success) {
      return next(
        new AppError(400, "VALIDATION_ERROR", "Request validation failed.", result.error.issues)
      );
    }
    req[property] = result.data;
    return next();
  };
}

module.exports = validate;
