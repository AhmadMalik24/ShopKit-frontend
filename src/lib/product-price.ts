export function parseProductPrice(value: string): number {
  const text = value.trim();
  if (!/^\$?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(text)) throw new Error("Enter a non-negative price with at most two decimal places.");
  const price = Number(text.replace(/[$,]/g, ""));
  if (!Number.isFinite(price) || price > Number.MAX_SAFE_INTEGER / 100) throw new Error("Enter a valid product price.");
  return price;
}
