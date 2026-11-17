export type BillingInvoice = {
  id: string; number: string; description: string; status: "paid"; currency: string;
  amountPaidCents: number; subtotalCents: number; totalCents: number;
  createdAt: string; paidAt: string | null; storeName: string;
  customerName: string | null; customerEmail: string | null;
  hostedInvoiceUrl: string | null; hasPdf: boolean;
  lines: { description: string; quantity: number; amountCents: number }[];
  linesHasMore: boolean;
};
export type InvoicePage = { invoices: BillingInvoice[]; nextCursor: string | null };
export function invoiceMoney(cents: number, currency: string): string {
  const formatter = new Intl.NumberFormat("en-US", { style: "currency", currency });
  const decimals = formatter.resolvedOptions().maximumFractionDigits ?? 2;
  return formatter.format(cents / 10 ** decimals);
}
export function invoiceFilename(invoice: Pick<BillingInvoice, "number" | "id">) {
  return `${(invoice.number || invoice.id).replace(/[^a-zA-Z0-9_-]/g, "_")}.pdf`;
}
export function invoiceShareData(invoice: BillingInvoice): ShareData {
  const text = `Receipt ${invoice.number}: ${invoiceMoney(invoice.amountPaidCents, invoice.currency)} paid for ${invoice.description}.`;
  let url: string | undefined;
  if (invoice.hostedInvoiceUrl) {
    try {
      const candidate = new URL(invoice.hostedInvoiceUrl);
      if (candidate.protocol === "https:" && !candidate.username && !candidate.password && !candidate.port && (candidate.hostname === "stripe.com" || candidate.hostname.endsWith(".stripe.com"))) url = candidate.href;
    } catch { /* Share text when a hosted link is unavailable. */ }
  }
  return { title: `Receipt ${invoice.number}`, text, ...(url ? { url } : {}) };
}
export function downloadInvoiceFile(file: File) {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url; link.download = file.name; document.body.appendChild(link); link.click(); link.remove();
  // Keep the object URL alive until the browser has started reading the download.
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
