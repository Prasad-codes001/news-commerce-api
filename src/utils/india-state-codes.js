const stateCodes = new Set([
  "AN", "AP", "AR", "AS", "BR", "CH", "CG", "DN", "DD", "DL", "GA", "GJ",
  "HR", "HP", "JK", "JH", "KA", "KL", "LA", "LD", "MP", "MH", "MN", "ML",
  "MZ", "NL", "OD", "PY", "PB", "RJ", "SK", "TN", "TS", "TR", "UP", "UK",
  "WB",
]);

function isIndianStateCode(value) {
  return stateCodes.has(value);
}

module.exports = { isIndianStateCode };
