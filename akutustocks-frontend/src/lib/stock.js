
/**
 * Status stok produk berdasarkan stok masing-masing gudang.
 * Habis jika total stok seluruh gudang <= 0.
 * Menipis jika minimal satu gudang memiliki stok <= batas minimum.
 */
export function stockStatus(total, min, stocks = []) {
  if (total <= 0) return "OUT";

  const hasLowStock = stocks.some(
    (stock) => (stock.quantity ?? 0) <= min
  );

  if (hasLowStock) return "LOW";

  return "OK";
}

/** Ringkas data produk dari API: total, qty per gudang, tanggal pengecekan terakhir. */
export function summarizeProduct(p) {
  const stocks = p.stocks ?? [];

  const byWarehouse = Object.fromEntries(
    stocks.map((s) => [s.warehouse_id, s.quantity ?? 0])
  );

  const total = stocks.reduce(
    (sum, s) => sum + (s.quantity ?? 0),
    0
  );

  const dates = stocks
    .map((s) => s.last_checked_at)
    .filter(Boolean)
    .sort();

  return {
    ...p,
    byWarehouse,
    total,
    lastChecked: dates.at(-1) ?? null,
    status: stockStatus(total, p.min_stock ?? 0, stocks),
  };
}
