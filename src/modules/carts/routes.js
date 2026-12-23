const { Router } = require("express");
const { z } = require("zod");
const authenticate = require("../../middleware/authenticate");
const validate = require("../../middleware/validate");
const asyncHandler = require("../../utils/async-handler");
const controller = require("./controller");

const router = Router();
const idParams = z.object({ itemId: z.string().uuid() });
const addSchema = z.object({
  productId: z.string().uuid(),
  quantity: z.number().int().min(1).max(99),
});
const quantitySchema = z.object({ quantity: z.number().int().min(1).max(99) });

router.use(authenticate);
router.get("/", asyncHandler(controller.get));
router.post("/items", validate(addSchema), asyncHandler(controller.add));
router.patch("/items/:itemId", validate(idParams, "params"), validate(quantitySchema), asyncHandler(controller.update));
router.delete("/items/:itemId", validate(idParams, "params"), asyncHandler(controller.remove));

module.exports = router;
