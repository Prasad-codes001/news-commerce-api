const AppError = require("../utils/app-error");

function authorize(...roles) {
  return function authorizeRequest(req, _res, next) {
    if (!req.user || !roles.includes(req.user.role)) {
      return next(new AppError(403, "FORBIDDEN", "You do not have permission to do this."));
    }
    return next();
  };
}

module.exports = authorize;
