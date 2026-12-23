const service = require("./service");

async function checkout(req, res) {
  res.status(201).json({ data: await service.checkout(req.user.id) });
}

async function list(req, res) {
  const page = Number(req.query.page || 1);
  const limit = Number(req.query.limit || 20);
  const data = await service.listOrders(req.user.id, { limit, offset: (page - 1) * limit });
  res.status(200).json({ data, pagination: { page, limit } });
}

async function get(req, res) {
  res.status(200).json({ data: await service.getOrder(req.params.id, req.user.id) });
}

async function cancel(req, res) {
  res.status(200).json({
    data: await service.transition(req.params.id, "cancelled", req.user, false),
  });
}

async function updateStatus(req, res) {
  res.status(200).json({
    data: await service.transition(req.params.id, req.body.status, req.user, true),
  });
}

module.exports = { checkout, list, get, cancel, updateStatus };
