import { invoiceFilename, invoiceMoney, type BillingInvoice } from "./invoices";

/** Generate a themed payment receipt from an authenticated, verified invoice.
 * Canvas preserves Unicode names without embedding remote or third-party fonts.
 * The original itemized Stripe invoice remains available through its hosted link.
 */
export async function createReceiptPdf(invoice: BillingInvoice, themeElement: HTMLElement): Promise<File> {
  const { PDFDocument } = await import("pdf-lib");
  if (document.fonts) await Promise.race([document.fonts.ready, new Promise(resolve => window.setTimeout(resolve, 2000))]);
  const style = getComputedStyle(themeElement);
  const color = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback;
  const background = color("--panel", "#ffffff"); const text = color("--text", "#102a43");
  const muted = color("--muted", "#607789"); const accent = color("--purple", "#0f766e");
  const doc = await PDFDocument.create();
  doc.setTitle(`Receipt ${invoice.number}`); doc.setAuthor("ShopKit");
  doc.setSubject(`${invoiceMoney(invoice.amountPaidCents, invoice.currency)} paid · ${invoice.number}`);
  doc.setCreationDate(new Date(invoice.paidAt || invoice.createdAt));
  let canvas!: HTMLCanvasElement; let context!: CanvasRenderingContext2D; let y = 0;
  const pages: HTMLCanvasElement[] = [];
  function page() {
    canvas = document.createElement("canvas"); canvas.width = 1190; canvas.height = 1684;
    const next = canvas.getContext("2d"); if (!next) throw new Error("PDF receipts are unavailable in this browser.");
    context = next; context.scale(2, 2); context.fillStyle = background; context.fillRect(0,0,595,842);
    pages.push(canvas); y = 58;
    context.font = "700 24px Arial, sans-serif"; context.fillStyle = accent; context.fillText("shopkit",48,y);
    context.font = "700 10px Arial, sans-serif"; context.fillText("PAID SUBSCRIPTION RECEIPT",330,y); y += 44;
  }
  function line(value: string, size = 12, fill = text, bold = false) {
    if (y > 760) page();
    context.font = `${bold ? 700 : 400} ${size}px Arial, sans-serif`; context.fillStyle = fill;
    const width = 499; let current = "";
    for (const character of String(value)) {
      if (character === "\n" || context.measureText(current + character).width > width) {
        context.fillText(current,48,y); y += size * 1.5; current = character === "\n" ? "" : character;
        if (y > 760) { page(); context.font = `${bold ? 700 : 400} ${size}px Arial, sans-serif`; context.fillStyle = fill; }
      } else current += character;
    }
    if (current) context.fillText(current,48,y);
    y += size * 1.6;
  }
  page();
  line(`Receipt ${invoice.number}`,22,text,true);
  line(invoice.storeName,14,muted); y += 12;
  line(invoiceMoney(invoice.amountPaidCents, invoice.currency),32,accent,true);
  line("Amount paid",11,muted); y += 24;
  line(`Paid on: ${new Date(invoice.paidAt || invoice.createdAt).toLocaleString()}`);
  if (invoice.customerName) line(`Billed to: ${invoice.customerName}`);
  if (invoice.customerEmail) line(invoice.customerEmail,11,muted);
  line(`Invoice ID: ${invoice.id}`,10,muted); y += 20;
  line("Payment details",14,text,true);
  line(invoice.description.slice(0,500),12);
  for (const item of invoice.lines.slice(0,10)) line(`${item.quantity} × ${item.description.slice(0,200)} — ${invoiceMoney(item.amountCents, invoice.currency)}`,11,muted);
  y += 16;
  line(`Invoice total: ${invoiceMoney(invoice.totalCents, invoice.currency)}`,12,text,true);
  line(`Amount paid: ${invoiceMoney(invoice.amountPaidCents, invoice.currency)}`,12,accent,true); y += 18;
  line("Generated from your verified paid subscription invoice.",10,muted);
  line("For the original itemized invoice, use Manage billing or the shared Stripe invoice link.",10,muted);
  for (const imageCanvas of pages) {
    const image = await doc.embedJpg(imageCanvas.toDataURL("image/jpeg",0.96));
    doc.addPage([595,842]).drawImage(image,{x:0,y:0,width:595,height:842});
  }
  const bytes = await doc.save();
  return new File([Uint8Array.from(bytes).buffer], invoiceFilename(invoice), { type: "application/pdf" });
}
