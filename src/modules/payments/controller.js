const service = require("./service");

async function simulate(req, res) {
  res.status(200).json({ data: await service.simulatePayment(req.params.orderId, req.user.id) });
}

async function get(req, res) {
  res.status(200).json({ data: await service.getPayment(req.params.orderId, req.user.id) });
}

module.exports = { simulate, get };
