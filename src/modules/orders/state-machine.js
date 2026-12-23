const AppError = require("../../utils/app-error");

const transitions = {
  pending: new Set(["confirmed", "cancelled"]),
  confirmed: new Set(["processing"]),
  processing: new Set(["completed"]),
  completed: new Set(),
  cancelled: new Set(),
  partially_refunded: new Set(),
  refunded: new Set(),
};

function assertOrderTransition(currentStatus, nextStatus) {
  if (!transitions[currentStatus] || !transitions[currentStatus].has(nextStatus)) {
    throw new AppError(
      409,
      "INVALID_ORDER_TRANSITION",
      `Order cannot transition from ${currentStatus} to ${nextStatus}.`
    );
  }
}

module.exports = { assertOrderTransition, transitions };
