const assert = require("node:assert/strict");
const { after, test } = require("node:test");
const { randomUUID } = require("node:crypto");
const request = require("supertest");
const app = require("../../src/app");
const pool = require("../../src/db/pool");

const suffix = randomUUID();
const emails = [`customer-${suffix}@example.test`, `customer2-${suffix}@example.test`];
const users = [];

after(async () => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const userResult = await client.query(
      "SELECT id FROM users WHERE email = ANY($1::varchar[])",
      [emails]
    );
    const userIds = userResult.rows.map((row) => row.id);
    if (userIds.length) {
      const orderResult = await client.query(
        "SELECT id FROM orders WHERE user_id = ANY($1::uuid[])",
        [userIds]
      );
      const orderIds = orderResult.rows.map((row) => row.id);
      if (orderIds.length) {
        await client.query("DELETE FROM refunds WHERE order_id = ANY($1::uuid[])", [orderIds]);
        await client.query("DELETE FROM invoices WHERE order_id = ANY($1::uuid[])", [orderIds]);
        await client.query("DELETE FROM order_status_history WHERE order_id = ANY($1::uuid[])", [orderIds]);
        await client.query("DELETE FROM order_items WHERE order_id = ANY($1::uuid[])", [orderIds]);
        await client.query("DELETE FROM payments WHERE order_id = ANY($1::uuid[])", [orderIds]);
        await client.query("DELETE FROM orders WHERE id = ANY($1::uuid[])", [orderIds]);
      }
      await client.query(
        "DELETE FROM cart_items ci USING carts c WHERE ci.cart_id = c.id AND c.user_id = ANY($1::uuid[])",
        [userIds]
      );
      await client.query("DELETE FROM carts WHERE user_id = ANY($1::uuid[])", [userIds]);
      await client.query("DELETE FROM users WHERE id = ANY($1::uuid[])", [userIds]);
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
});

test("authenticated commerce workflow completes checkout, invoicing, and refunds", async () => {
  const unauthorized = await request(app).get("/api/cart");
  assert.equal(unauthorized.status, 401);

  const malformedJson = await request(app)
    .post("/api/auth/login")
    .set("Content-Type", "application/json")
    .send('{"email":');
  assert.equal(malformedJson.status, 400);
  assert.equal(malformedJson.body.error.code, "INVALID_JSON");

  const invalidRegistration = await request(app).post("/api/auth/register").send({
    fullName: "",
    email: "not-an-email",
    password: "short",
    stateCode: "ZZ",
  });
  assert.equal(invalidRegistration.status, 400);

  for (const [index, stateCode] of ["GJ", "MH"].entries()) {
    const response = await request(app).post("/api/auth/register").send({
      fullName: `Test Customer ${index + 1}`,
      email: emails[index],
      password: "Test-password-42",
      stateCode,
    });
    assert.equal(response.status, 201);
    assert.equal(response.body.data.user.password_hash, undefined);
    users.push(response.body.data.user);
  }

  const invalidCredentials = await request(app).post("/api/auth/login").send({
    email: emails[0],
    password: "incorrect-password",
  });
  assert.equal(invalidCredentials.status, 401);

  const productsResponse = await request(app).get("/api/products?limit=10");
  assert.equal(productsResponse.status, 200);
  assert.ok(productsResponse.body.data.length > 0);
  const product = productsResponse.body.data[0];
  const secondProduct = productsResponse.body.data.find((item) => item.id !== product.id);
  const customerTokens = await Promise.all(emails.map(login));

  const invalidCartItem = await request(app)
    .post("/api/cart/items")
    .set("Authorization", `Bearer ${customerTokens[0].token}`)
    .send({ productId: product.id, quantity: 0 });
  assert.equal(invalidCartItem.status, 400);

  for (const token of customerTokens) {
    const added = await request(app)
      .post("/api/cart/items")
      .set("Authorization", `Bearer ${token.token}`)
      .send({ productId: product.id, quantity: 1 });
    assert.equal(added.status, 201);
    assert.equal(added.body.data.items[0].unitPrice, product.price);
  }

  const cart = await request(app)
    .get("/api/cart")
    .set("Authorization", `Bearer ${customerTokens[0].token}`);
  assert.equal(cart.status, 200);
  const cartItemId = cart.body.data.items[0].id;
  const quantityUpdated = await request(app)
    .patch(`/api/cart/items/${cartItemId}`)
    .set("Authorization", `Bearer ${customerTokens[0].token}`)
    .send({ quantity: 2 });
  assert.equal(quantityUpdated.status, 200);
  assert.equal(quantityUpdated.body.data.items[0].quantity, 2);
  const quantityRestored = await request(app)
    .patch(`/api/cart/items/${cartItemId}`)
    .set("Authorization", `Bearer ${customerTokens[0].token}`)
    .send({ quantity: 1 });
  assert.equal(quantityRestored.status, 200);

  const extraItem = await request(app)
    .post("/api/cart/items")
    .set("Authorization", `Bearer ${customerTokens[1].token}`)
    .send({ productId: secondProduct.id, quantity: 1 });
  assert.equal(extraItem.status, 201);
  const extraCartItemId = extraItem.body.data.items.find((item) => item.productId === secondProduct.id).id;
  const itemRemoved = await request(app)
    .delete(`/api/cart/items/${extraCartItemId}`)
    .set("Authorization", `Bearer ${customerTokens[1].token}`);
  assert.equal(itemRemoved.status, 200);
  assert.equal(itemRemoved.body.data.items.length, 1);

  const checkoutResponses = await Promise.all(customerTokens.map((token) =>
    request(app).post("/api/orders/checkout").set("Authorization", `Bearer ${token.token}`).send({})
  ));
  assert.deepEqual(checkoutResponses.map((response) => response.status), [201, 201]);
  const [localOrder, interStateOrder] = checkoutResponses.map((response) => response.body.data);
  assert.equal(localOrder.order.status, "pending");
  assert.notEqual(localOrder.invoice.invoice_number, interStateOrder.invoice.invoice_number);
  assert.ok(Number(localOrder.invoice.cgst_amount) > 0);
  assert.ok(Number(localOrder.invoice.sgst_amount) > 0);
  assert.equal(Number(localOrder.invoice.igst_amount), 0);
  assert.ok(Number(interStateOrder.invoice.igst_amount) > 0);

  const cancelledOrder = await request(app)
    .post(`/api/orders/${interStateOrder.order.id}/cancel`)
    .set("Authorization", `Bearer ${customerTokens[1].token}`);
  assert.equal(cancelledOrder.status, 200);
  assert.equal(cancelledOrder.body.data.status, "cancelled");

  const invoiceResponse = await request(app)
    .get(`/api/invoices/${localOrder.order.id}`)
    .set("Authorization", `Bearer ${customerTokens[0].token}`);
  assert.equal(invoiceResponse.status, 200);
  assert.equal(invoiceResponse.body.data.invoice_number, localOrder.invoice.invoice_number);

  const simulatedPayment = await request(app)
    .post(`/api/payments/${localOrder.order.id}/simulate`)
    .set("Authorization", `Bearer ${customerTokens[0].token}`);
  assert.equal(simulatedPayment.status, 200);
  assert.equal(simulatedPayment.body.data.provider, "simulated");
  assert.equal(simulatedPayment.body.data.paymentStatus, "succeeded");

  const forbiddenTransition = await request(app)
    .patch(`/api/orders/${localOrder.order.id}/status`)
    .set("Authorization", `Bearer ${customerTokens[0].token}`)
    .send({ status: "processing" });
  assert.equal(forbiddenTransition.status, 403);

  const excessiveRefund = await request(app)
    .post(`/api/refunds/orders/${localOrder.order.id}`)
    .set("Authorization", `Bearer ${customerTokens[0].token}`)
    .send({ amount: "999999.00", reason: "Exceeds payment" });
  assert.equal(excessiveRefund.status, 409);

  const refundResponse = await request(app)
    .post(`/api/refunds/orders/${localOrder.order.id}`)
    .set("Authorization", `Bearer ${customerTokens[0].token}`)
    .send({ amount: "1.00", reason: "Duplicate subscription" });
  assert.equal(refundResponse.status, 201);
  const refundId = refundResponse.body.data.id;

  const refundOverReservedBalance = await request(app)
    .post(`/api/refunds/orders/${localOrder.order.id}`)
    .set("Authorization", `Bearer ${customerTokens[0].token}`)
    .send({ amount: localOrder.order.total_amount, reason: "Exceeds remaining balance" });
  assert.equal(refundOverReservedBalance.status, 409);

  await pool.query("UPDATE users SET role = 'admin' WHERE id = $1", [users[0].id]);
  const admin = await login(emails[0]);
  const invalidAdminTransition = await request(app)
    .patch(`/api/orders/${localOrder.order.id}/status`)
    .set("Authorization", `Bearer ${admin.token}`)
    .send({ status: "completed" });
  assert.equal(invalidAdminTransition.status, 409);

  const processing = await request(app)
    .patch(`/api/orders/${localOrder.order.id}/status`)
    .set("Authorization", `Bearer ${admin.token}`)
    .send({ status: "processing" });
  assert.equal(processing.status, 200);
  const completed = await request(app)
    .patch(`/api/orders/${localOrder.order.id}/status`)
    .set("Authorization", `Bearer ${admin.token}`)
    .send({ status: "completed" });
  assert.equal(completed.status, 200);

  const approval = await request(app)
    .post(`/api/refunds/${refundId}/review`)
    .set("Authorization", `Bearer ${admin.token}`)
    .send({ decision: "approved", note: "Approved for manual refund." });
  assert.equal(approval.status, 200);
  assert.equal(approval.body.data.status, "approved");

  const processed = await request(app)
    .post(`/api/refunds/${refundId}/record-payment`)
    .set("Authorization", `Bearer ${admin.token}`)
    .send({ externalReference: `BANK-${suffix}` });
  assert.equal(processed.status, 200);
  assert.equal(processed.body.data.paymentStatus, "partially_refunded");

  const payment = await request(app)
    .get(`/api/payments/${localOrder.order.id}`)
    .set("Authorization", `Bearer ${customerTokens[0].token}`);
  assert.equal(payment.status, 200);
  assert.equal(payment.body.data.status, "partially_refunded");

  const finalRefund = await request(app)
    .post(`/api/refunds/orders/${localOrder.order.id}`)
    .set("Authorization", `Bearer ${customerTokens[0].token}`)
    .send({
      amount: (Number(localOrder.order.total_amount) - 1).toFixed(2),
      reason: "Cancel remaining subscription",
    });
  assert.equal(finalRefund.status, 201);
  const finalApproval = await request(app)
    .post(`/api/refunds/${finalRefund.body.data.id}/review`)
    .set("Authorization", `Bearer ${admin.token}`)
    .send({ decision: "approved" });
  assert.equal(finalApproval.status, 200);
  const finalProcessing = await request(app)
    .post(`/api/refunds/${finalRefund.body.data.id}/record-payment`)
    .set("Authorization", `Bearer ${admin.token}`)
    .send({ externalReference: `BANK-FINAL-${suffix}` });
  assert.equal(finalProcessing.status, 200);
  assert.equal(finalProcessing.body.data.paymentStatus, "refunded");
  assert.equal(finalProcessing.body.data.orderStatus, "refunded");
});

async function login(email) {
  const response = await request(app).post("/api/auth/login").send({
    email,
    password: "Test-password-42",
  });
  assert.equal(response.status, 200);
  return response.body.data;
}
