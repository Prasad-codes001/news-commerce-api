const { fromCents, toBasisPoints } = require("./money");

function calculateTax(taxableCents, ratePercent, intraState) {
  const rateBasisPoints = toBasisPoints(ratePercent);
  const totalTaxCents = Math.round((taxableCents * rateBasisPoints) / 10000);
  const cgstCents = intraState ? Math.floor(totalTaxCents / 2) : 0;
  const sgstCents = intraState ? totalTaxCents - cgstCents : 0;
  const igstCents = intraState ? 0 : totalTaxCents;

  return {
    taxableAmount: fromCents(taxableCents),
    cgstAmount: fromCents(cgstCents),
    sgstAmount: fromCents(sgstCents),
    igstAmount: fromCents(igstCents),
    totalTax: fromCents(totalTaxCents),
    totalAmount: fromCents(taxableCents + totalTaxCents),
    cgstCents,
    sgstCents,
    igstCents,
    totalTaxCents,
  };
}

module.exports = { calculateTax };
