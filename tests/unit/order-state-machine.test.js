const assert = require("node:assert/strict");
const test = require("node:test");
const { assertOrderTransition } = require("../../src/modules/orders/state-machine");

test("order state machine allows defined forward transitions", () => {
  assert.doesNotThrow(() => assertOrderTransition("pending", "confirmed"));
  assert.doesNotThrow(() => assertOrderTransition("confirmed", "processing"));
  assert.doesNotThrow(() => assertOrderTransition("processing", "completed"));
});

test("order state machine rejects skipped and terminal transitions", () => {
  assert.throws(
    () => assertOrderTransition("pending", "completed"),
    { message: "Order cannot transition from pending to completed." }
  );
  assert.throws(() => assertOrderTransition("cancelled", "confirmed"));
  assert.throws(() => assertOrderTransition("completed", "processing"));
});
