/**
 * Integer minor-unit (paise) currency arithmetic and formatting helpers.
 * Keeping calculations in integer paise (1 INR = 100 paise) avoids IEEE-754 rounding drift.
 */

export function toPaise(amountInr) {
  if (amountInr === '' || amountInr === null || amountInr === undefined) return NaN;
  const num = Number(amountInr);
  if (!Number.isFinite(num)) return NaN;
  return Math.round(num * 100);
}

export function fromPaise(paise) {
  if (!Number.isFinite(paise)) return 0;
  return Math.round(paise) / 100;
}

export function computeLineTotalPaise(quantity, unitCostInr) {
  const qty = Number(quantity);
  const unitPaise = toPaise(unitCostInr);
  if (!Number.isFinite(qty) || !Number.isFinite(unitPaise)) return NaN;
  return Math.round(qty * unitPaise);
}

export function sumBudgetPaise(items = []) {
  let total = 0;
  for (const item of items) {
    const p = toPaise(item?.amount);
    if (Number.isFinite(p)) {
      total += p;
    }
  }
  return total;
}

export function formatINR(amountInr) {
  const num = Number(amountInr);
  if (!Number.isFinite(num)) return '₹0';
  const hasDecimals = Math.round(num * 100) % 100 !== 0;
  return (
    '₹' +
    num.toLocaleString('en-IN', {
      minimumFractionDigits: hasDecimals ? 2 : 0,
      maximumFractionDigits: hasDecimals ? 2 : 0,
    })
  );
}

export function formatINRFromPaise(paise) {
  return formatINR(fromPaise(paise));
}

export function formatINRAscii(amountInr) {
  const num = Number(amountInr);
  if (!Number.isFinite(num)) return 'INR 0';
  const hasDecimals = Math.round(num * 100) % 100 !== 0;
  return (
    'INR ' +
    num.toLocaleString('en-IN', {
      minimumFractionDigits: hasDecimals ? 2 : 0,
      maximumFractionDigits: hasDecimals ? 2 : 0,
    })
  );
}
