const repository = require("./repository");
const service = require("./service");

async function list(req, res) {
  res.status(200).json({ data: await repository.listForUser(req.user.id) });
}

async function request(req, res) {
  res.status(201).json({
    data: await service.requestRefund(req.params.orderId, req.user.id, req.body),
  });
}

async function review(req, res) {
  res.status(200).json({
    data: await service.reviewRefund(req.params.id, req.user.id, req.body),
  });
}

async function recordPayment(req, res) {
  res.status(200).json({
    data: await service.recordManualRefund(req.params.id, req.user.id, req.body.externalReference),
  });
}

module.exports = { list, request, review, recordPayment };
