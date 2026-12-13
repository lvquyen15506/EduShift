/** Vietnamese đồng, as shown everywhere money appears: 120.000 ₫ */
export const formatVnd = (value: number) =>
  new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(value);

/** Short form for chart labels: 1,2 tr, 350 k */
export const shortVnd = (value: number) => {
  if (Math.abs(value) >= 1_000_000)
    return (value / 1_000_000).toLocaleString('vi-VN', { maximumFractionDigits: 1 }) + ' tr';
  if (Math.abs(value) >= 1_000) return Math.round(value / 1_000) + ' k';
  return String(value);
};
