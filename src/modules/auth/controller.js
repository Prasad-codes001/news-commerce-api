const service = require("./service");

async function register(req, res) {
  const result = await service.register(req.body);
  res.status(201).json({ data: result });
}

async function login(req, res) {
  const result = await service.login(req.body);
  res.status(200).json({ data: result });
}

module.exports = { register, login };
