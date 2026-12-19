export function calculateGst(amountPaise: number, ratePercent: number) {
  if (!Number.isSafeInteger(amountPaise) || amountPaise < 0) throw new RangeError("Amount must be a non-negative integer number of paise.");
  if (!Number.isFinite(ratePercent) || ratePercent < 0 || ratePercent > 100) throw new RangeError("GST rate must be between 0 and 100.");
  const taxPaise = Math.round((amountPaise * ratePercent) / 100);
  return { taxablePaise: amountPaise, taxPaise, totalPaise: amountPaise + taxPaise };
}
