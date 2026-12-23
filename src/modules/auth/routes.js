const { Router } = require("express");
const { z } = require("zod");
const { isIndianStateCode } = require("../../utils/india-state-codes");
const controller = require("./controller");
const validate = require("../../middleware/validate");
const asyncHandler = require("../../utils/async-handler");

const router = Router();
const stateCode = z.string().refine(isIndianStateCode, "Use a valid two-letter Indian state/UT code.");

const registrationSchema = z.object({
  fullName: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(254),
  password: z.string().min(10).max(72)
    .refine((value) => Buffer.byteLength(value, "utf8") <= 72, "Password must be at most 72 UTF-8 bytes."),
  stateCode,
});

const loginSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(72),
});

router.post("/register", validate(registrationSchema), asyncHandler(controller.register));
router.post("/login", validate(loginSchema), asyncHandler(controller.login));

module.exports = router;
