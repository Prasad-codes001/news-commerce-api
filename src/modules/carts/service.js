const AppError = require("../../utils/app-error");
const repository = require("./repository");

async function getCart(userId) {
  return repository.getCart(userId);
}

async function addItem(userId, input) {
  const result = await repository.addItem(userId, input.productId, input.quantity);
  if (!result.productFound) {
    throw new AppError(404, "PRODUCT_NOT_FOUND", "Active product was not found.");
  }
  if (!result.added) {
    throw new AppError(400, "QUANTITY_LIMIT", "Cart item quantity cannot exceed 99.");
  }
  return repository.getCart(userId);
}

async function updateItem(userId, itemId, quantity) {
  if (!(await repository.updateItem(userId, itemId, quantity))) {
    throw new AppError(404, "CART_ITEM_NOT_FOUND", "Cart item was not found.");
  }
  return repository.getCart(userId);
}

async function removeItem(userId, itemId) {
  if (!(await repository.removeItem(userId, itemId))) {
    throw new AppError(404, "CART_ITEM_NOT_FOUND", "Cart item was not found.");
  }
  return repository.getCart(userId);
}

module.exports = { getCart, addItem, updateItem, removeItem };
