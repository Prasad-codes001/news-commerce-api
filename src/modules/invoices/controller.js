const AppError = require("../../utils/app-error");
const repository = require("./repository");

async function get(req, res) {
  const invoice = await repository.findInvoice(req.params.orderId, req.user.id);
  if (!invoice) {
    throw new AppError(404, "INVOICE_NOT_FOUND", "Invoice was not found.");
  }
  res.status(200).json({ data: invoice });
}

module.exports = { get };
