const express = require("express");
const helmet = require("helmet");
const pool = require("./db/pool");
const AppError = require("./utils/app-error");

const app = express();

app.use(helmet());
app.use(express.json({ limit: "32kb" }));

app.get("/health", (_req, res) => {
  res.status(200).json({ status: "ok" });
});

app.get("/health/ready", async (_req, res, next) => {
  try {
    await pool.query("SELECT 1");
    res.status(200).json({ status: "ready", database: "connected" });
  } catch (error) {
    next(error);
  }
});

app.use("/api/auth", require("./modules/auth/routes"));
app.use("/api/products", require("./modules/products/routes"));
app.use("/api/cart", require("./modules/carts/routes"));
app.use("/api/orders", require("./modules/orders/routes"));
app.use("/api/payments", require("./modules/payments/routes"));
app.use("/api/invoices", require("./modules/invoices/routes"));
app.use("/api/refunds", require("./modules/refunds/routes"));

app.use((_req, _res, next) => {
  next(new AppError(404, "ROUTE_NOT_FOUND", "API route was not found."));
});

app.use((error, _req, res, _next) => {
  const status = Number.isInteger(error.status) ? error.status : 500;
  const invalidJson = error.type === "entity.parse.failed";
  if (status >= 500) console.error(error);
  res.status(status).json({
    error: {
      code: error.code || (invalidJson ? "INVALID_JSON" : "INTERNAL_SERVER_ERROR"),
      message: status >= 500
        ? "An unexpected server error occurred."
        : invalidJson
          ? "Request body must contain valid JSON."
          : error.message,
      ...(error.details ? { details: error.details } : {}),
    },
  });
});

module.exports = app;