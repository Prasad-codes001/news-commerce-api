const assert = require("node:assert/strict");
const test = require("node:test");
const { calculateTax } = require("../../src/utils/gst");

test("GST splits into CGST and SGST for an intra-state sale", () => {
  const result = calculateTax(10000, "18.00", true);

  assert.deepEqual(
    {
      taxableAmount: result.taxableAmount,
      cgstAmount: result.cgstAmount,
      sgstAmount: result.sgstAmount,
      igstAmount: result.igstAmount,
      totalAmount: result.totalAmount,
    },
    {
      taxableAmount: "100.00",
      cgstAmount: "9.00",
      sgstAmount: "9.00",
      igstAmount: "0.00",
      totalAmount: "118.00",
    }
  );
});

test("GST uses IGST for an inter-state sale", () => {
  const result = calculateTax(10000, "18.00", false);

  assert.deepEqual(
    [result.cgstAmount, result.sgstAmount, result.igstAmount, result.totalAmount],
    ["0.00", "0.00", "18.00", "118.00"]
  );
});

test("rounded tax split preserves an odd paise", () => {
  const result = calculateTax(3, "18.00", true);

  assert.equal(result.cgstCents + result.sgstCents, result.totalTaxCents);
});
