import type { Product } from "./api";

export type ProductStatus = "Active" | "Low stock" | "Out of stock";
export const LOW_STOCK_THRESHOLD = 10;

export function productInventory(product: Pick<Product, "stock" | "is_available">): { stock: number | null; status: ProductStatus } {
  const quantity = product.stock;
  const stock = typeof quantity === "number" && Number.isSafeInteger(quantity) && quantity >= 0 ? quantity : null;
  const status = !product.is_available || stock === 0 ? "Out of stock"
    : stock !== null && stock <= LOW_STOCK_THRESHOLD ? "Low stock" : "Active";
  return { stock, status };
}

export function stockLabel(stock: number | null, available: boolean) {
  if (!available) return "Unavailable";
  return stock === null ? "Stock not tracked" : `${stock} units in stock`;
}
