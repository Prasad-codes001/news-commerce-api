const service = require("./service");

async function get(req, res) {
  res.status(200).json({ data: await service.getCart(req.user.id) });
}

async function add(req, res) {
  res.status(201).json({ data: await service.addItem(req.user.id, req.body) });
}

async function update(req, res) {
  res.status(200).json({
    data: await service.updateItem(req.user.id, req.params.itemId, req.body.quantity),
  });
}

async function remove(req, res) {
  res.status(200).json({
    data: await service.removeItem(req.user.id, req.params.itemId),
  });
}

module.exports = { get, add, update, remove };
