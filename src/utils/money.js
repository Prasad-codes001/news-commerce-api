function toCents(value) {
  const text = String(value);
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(text);
  if (!match) {
    throw new Error(`Invalid monetary value: ${text}`);
  }
  return Number(match[1]) * 100 + Number((match[2] || "").padEnd(2, "0"));
}

function fromCents(cents) {
  return (cents / 100).toFixed(2);
}

function toBasisPoints(ratePercent) {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(String(ratePercent));
  if (!match) {
    throw new Error(`Invalid percentage value: ${ratePercent}`);
  }
  return Number(match[1]) * 100 + Number((match[2] || "").padEnd(2, "0"));
}

module.exports = { toCents, fromCents, toBasisPoints };
