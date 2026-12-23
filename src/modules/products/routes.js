const { Router } = require("express");
const { z } = require("zod");
const controller = require("./controller");
const validate = require("../../middleware/validate");
const asyncHandler = require("../../utils/async-handler");

const router = Router();
const uuidParams = z.object({ id: z.string().uuid() });
const pagination = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
});

router.get("/", validate(pagination, "query"), asyncHandler(controller.list));
router.get("/:id", validate(uuidParams, "params"), asyncHandler(controller.get));

module.exports = router;
