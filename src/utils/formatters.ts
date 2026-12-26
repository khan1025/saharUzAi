export function formatMoney(amount: number): string {
  if (typeof amount !== 'number' || isNaN(amount)) return '0 so‘m';
  return amount.toLocaleString('uz-UZ') + ' so‘m';
}
