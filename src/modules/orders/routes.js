const { Router } = require("express");
const { z } = require("zod");
const authenticate = require("../../middleware/authenticate");
const authorize = require("../../middleware/authorize");
const validate = require("../../middleware/validate");
const asyncHandler = require("../../utils/async-handler");
const controller = require("./controller");

const router = Router();
const idParams = z.object({ id: z.string().uuid() });
const pagination = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
});
const statusSchema = z.object({
  status: z.enum(["confirmed", "processing", "completed"]),
});

router.use(authenticate);
router.post("/checkout", asyncHandler(controller.checkout));
router.get("/", validate(pagination, "query"), asyncHandler(controller.list));
router.get("/:id", validate(idParams, "params"), asyncHandler(controller.get));
router.post("/:id/cancel", validate(idParams, "params"), asyncHandler(controller.cancel));
router.patch("/:id/status", authorize("admin"), validate(idParams, "params"), validate(statusSchema), asyncHandler(controller.updateStatus));

module.exports = router;
