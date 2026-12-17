export function stockLabel(count) {
  if (count <= 0) return 'Out of stock';
  if (count === 1) return 'Only one left';
  if (count < 10) return 'Few Stocks Left';
  return 'In stock';
}
