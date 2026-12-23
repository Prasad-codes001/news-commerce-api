const { Router } = require("express");
const { z } = require("zod");
const authenticate = require("../../middleware/authenticate");
const validate = require("../../middleware/validate");
const asyncHandler = require("../../utils/async-handler");
const controller = require("./controller");

const router = Router();
const orderParams = z.object({ orderId: z.string().uuid() });

router.use(authenticate);
router.post("/:orderId/simulate", validate(orderParams, "params"), asyncHandler(controller.simulate));
router.get("/:orderId", validate(orderParams, "params"), asyncHandler(controller.get));

module.exports = router;
