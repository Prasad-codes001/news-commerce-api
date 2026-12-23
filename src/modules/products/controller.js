const AppError = require("../../utils/app-error");
const repository = require("./repository");

async function list(req, res) {
  const page = Number(req.query.page || 1);
  const limit = Number(req.query.limit || 20);
  const result = await repository.listProducts({ limit, offset: (page - 1) * limit });
  res.status(200).json({
    data: result.items,
    pagination: { page, limit, total: result.total },
  });
}

async function get(req, res) {
  const product = await repository.findProduct(req.params.id);
  if (!product) {
    throw new AppError(404, "PRODUCT_NOT_FOUND", "Product was not found.");
  }
  res.status(200).json({ data: product });
}

module.exports = { list, get };
