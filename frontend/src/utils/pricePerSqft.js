export function formatPricePerSqft(value) {
  if (value == null || value === '' || !['string', 'number'].includes(typeof value)) return '';
  const rate = Number(value);
  return Number.isFinite(rate) && rate > 0 ? `₹${rate.toLocaleString('en-IN', { maximumFractionDigits: 2 })} / sq.ft.` : '';
}
