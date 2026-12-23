const { Router } = require("express");
const { z } = require("zod");
const authenticate = require("../../middleware/authenticate");
const authorize = require("../../middleware/authorize");
const validate = require("../../middleware/validate");
const asyncHandler = require("../../utils/async-handler");
const controller = require("./controller");

const router = Router();
const orderParams = z.object({ orderId: z.string().uuid() });
const idParams = z.object({ id: z.string().uuid() });
const refundRequest = z.object({
  amount: z.string().regex(/^\d{1,10}(?:\.\d{1,2})?$/, "Use a decimal amount with up to two places."),
  reason: z.string().trim().min(3).max(500),
});
const reviewBody = z.object({
  decision: z.enum(["approved", "rejected"]),
  note: z.string().trim().max(500).optional(),
});
const manualPaymentBody = z.object({
  externalReference: z.string().trim().min(3).max(120),
});

router.use(authenticate);
router.get("/", asyncHandler(controller.list));
router.post("/orders/:orderId", validate(orderParams, "params"), validate(refundRequest), asyncHandler(controller.request));
router.post("/:id/review", authorize("admin"), validate(idParams, "params"), validate(reviewBody), asyncHandler(controller.review));
router.post("/:id/record-payment", authorize("admin"), validate(idParams, "params"), validate(manualPaymentBody), asyncHandler(controller.recordPayment));

module.exports = router;
