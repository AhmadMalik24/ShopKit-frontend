"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Download, FileText, Share2, X } from "lucide-react";
import { api } from "@/lib/api";
import { downloadInvoiceFile, invoiceMoney, invoiceShareData, type BillingInvoice, type InvoicePage } from "@/lib/invoices";
import { createReceiptPdf } from "@/lib/receipt-pdf";
import { useStoreResource } from "@/hooks/use-store-resource";

const date = (value: string) => new Date(value).toLocaleDateString();
export function BillingInvoices({ refreshKey }: { refreshKey: string }) {
  const history = useStoreResource<InvoicePage>("/billing/invoices", { invoices: [], nextCursor: null });
  const [selected, setSelected] = useState<string | null>(null);
  const [moreBusy, setMoreBusy] = useState(false);
  const [moreError, setMoreError] = useState("");
  const moreRequest = useRef<AbortController | null>(null);
  const previous = useRef(refreshKey);
  const reloadInvoices = history.reload;
  useEffect(() => {
    if (previous.current !== refreshKey) {
      previous.current = refreshKey; moreRequest.current?.abort(); void reloadInvoices();
    }
  }, [refreshKey, reloadInvoices]);
  useEffect(() => () => moreRequest.current?.abort(), []);
  const close = useCallback(() => setSelected(null), []);
  async function loadMore() {
    const snapshot = history.data;
    if (!snapshot.nextCursor || moreBusy || history.loading) return;
    const controller = new AbortController(); moreRequest.current = controller;
    setMoreBusy(true); setMoreError("");
    try {
      const page = await api<InvoicePage>(`/billing/invoices?cursor=${encodeURIComponent(snapshot.nextCursor)}`, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(30000)]) });
      if (controller.signal.aborted) return;
      history.setData(current => current !== snapshot ? current : { invoices: [...current.invoices, ...page.invoices.filter(invoice => !current.invoices.some(item => item.id === invoice.id))], nextCursor: page.nextCursor });
    } catch (error) { if (!controller.signal.aborted) setMoreError(error instanceof Error ? error.message : "Unable to load more invoices."); }
    finally { setMoreBusy(false); }
  }
  return <>
    <article className="billing-invoices-panel">
      <div className="billing-section-heading"><div><h2>Invoices</h2><p>Billing history</p></div><button type="button" className="billing-outline-button" disabled={history.loading || moreBusy} onClick={() => void history.reload()}><Download size={13} /> Refresh invoices</button></div>
      {history.error && <p className="auth-error" role="alert">{history.error}</p>}
      <div className="billing-table-wrap"><table className="billing-table"><thead><tr><th>Invoice</th><th>Date</th><th>Description</th><th>Amount</th><th>Status</th><th /></tr></thead><tbody>
        {history.data.invoices.map(invoice => <tr key={invoice.id} tabIndex={0} onClick={() => setSelected(invoice.id)} onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelected(invoice.id); } }}>
          <td><strong>{invoice.number}</strong></td><td>{date(invoice.paidAt || invoice.createdAt)}</td><td>{invoice.description}</td><td><strong>{invoiceMoney(invoice.amountPaidCents, invoice.currency)}</strong></td><td><span className="billing-paid"><i /> Paid</span></td><td><button type="button" className="billing-receipt-icon" aria-label={`Open receipt for ${invoice.number}`} onClick={event => { event.stopPropagation(); setSelected(invoice.id); }}><FileText size={15} /></button></td>
        </tr>)}
        {!history.data.invoices.length && <tr><td colSpan={6} role="status">{history.loading ? "Loading invoices…" : history.error ? "Invoices could not be loaded. Use Refresh invoices to retry." : "No paid subscription invoices yet. Your receipt will appear here after payment."}</td></tr>}
      </tbody></table></div>
      {moreError && <p className="auth-error" role="alert">{moreError}</p>}
      {history.data.nextCursor && <button type="button" className="billing-outline-button" disabled={moreBusy || history.loading} onClick={() => void loadMore()}>{moreBusy ? "Loading…" : "Load more invoices"}</button>}
    </article>
    {selected && <InvoiceReceipt key={selected} invoiceId={selected} onClose={close} />}
  </>;
}

function InvoiceReceipt({ invoiceId, onClose }: { invoiceId: string; onClose: () => void }) {
  const resource = useStoreResource<BillingInvoice | null>(`/billing/invoices/${encodeURIComponent(invoiceId)}`, null);
  const invoice = resource.data;
  const [file, setFile] = useState<File | null>(null);
  const [fileLoading, setFileLoading] = useState(false);
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [sharing, setSharing] = useState(false);
  const modal = useRef<HTMLElement>(null);
  const alive = useRef(false);
  const loadPdf = useCallback(async (receipt: BillingInvoice) => {
    setFileLoading(true); setActionError("");
    try {
      const result = await createReceiptPdf(receipt, modal.current || document.documentElement);
      if (!alive.current) return null;
      setFile(result); return result;
    } catch (error) {
      if (alive.current) setActionError(error instanceof Error ? error.message : "Unable to prepare the invoice PDF. Please retry Download.");
      return null;
    } finally { if (alive.current) setFileLoading(false); }
  }, []);
  useEffect(() => {
    alive.current = true;
    const lastFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden"; modal.current?.querySelector<HTMLButtonElement>(".modal-close-button")?.focus();
    const keydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); onClose(); }
      if (event.key === "Tab") {
        const controls = [...(modal.current?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], [tabindex="0"]') || [])];
        const first = controls[0]; const last = controls.at(-1);
        if (!first) { event.preventDefault(); return; }
        if (event.shiftKey && (document.activeElement === first || document.activeElement === modal.current)) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    window.addEventListener("keydown", keydown);
    return () => { alive.current = false; document.body.style.overflow = previousOverflow; window.removeEventListener("keydown", keydown); lastFocus?.focus(); };
  }, [onClose]);
  useEffect(() => {
    if (!invoice) return;
    let canceled = false;
    void createReceiptPdf(invoice, modal.current || document.documentElement).then(pdf => {
      if (alive.current && !canceled) setFile(pdf);
    }).catch(error => { if (alive.current && !canceled) setActionError(error instanceof Error ? error.message : "Unable to prepare the receipt PDF. Retry Download."); });
    return () => { canceled = true; };
  }, [invoice]);
  const preparingPdf = fileLoading || !!(invoice && !file && !actionError);
  async function download() {
    if (!invoice || fileLoading) return;
    const pdf = file || await loadPdf(invoice);
    if (pdf && alive.current) { downloadInvoiceFile(pdf); setNotice("Receipt downloaded."); }
  }
  async function share() {
    if (!invoice || sharing) return;
    setSharing(true); setActionError(""); setNotice("");
    const data = invoiceShareData(invoice);
    try {
      if (navigator.share) {
        if (file && navigator.canShare?.({ files: [file] })) await navigator.share({ title: data.title, text: data.text, files: [file] });
        else await navigator.share(data);
      } else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(data.url || data.text || "");
        if (alive.current) setNotice(data.url ? "Receipt link copied to your clipboard." : "Receipt details copied to your clipboard.");
      } else if (alive.current) setActionError("Sharing is unavailable in this browser. Download the receipt instead.");
    } catch (error) { if (alive.current && !(error instanceof DOMException && error.name === "AbortError")) setActionError("The receipt could not be shared. Please download it instead."); }
    finally { if (alive.current) setSharing(false); }
  }
  return createPortal(<div className="product-modal-layer" role="presentation" onMouseDown={event => { if (event.currentTarget === event.target) onClose(); }}>
    <section ref={modal} tabIndex={-1} className="billing-receipt-modal" style={{ maxHeight: "calc(100dvh - 32px)", overflowY: "auto" }} role="dialog" aria-modal="true" aria-labelledby="receipt-title">
      <button type="button" className="modal-close-button" onClick={onClose} aria-label="Close receipt"><X size={18} /></button>
      <div className="billing-receipt-header" style={{ paddingRight: 32 }}><div className="billing-modal-icon"><FileText size={22} /></div>{invoice && <span className="billing-paid"><i /> Paid</span>}</div>
      <span className="billing-label">Payment receipt</span><h2 id="receipt-title">{invoice ? `Receipt ${invoice.number}` : "Payment receipt"}</h2>
      {resource.loading && <p role="status">Loading receipt…</p>}
      {resource.error && <p className="auth-error" role="alert">{resource.error} <button className="billing-outline-button" onClick={() => void resource.reload()}>Retry</button></p>}
      {invoice && <>
        <p>Thank you for your payment. This receipt confirms your {invoice.description}.</p>
        <div className="billing-receipt-details"><span><small>Store</small><strong>{invoice.storeName}</strong></span><span><small>Date paid</small><strong>{date(invoice.paidAt || invoice.createdAt)}</strong></span><span><small>Amount paid</small><strong>{invoiceMoney(invoice.amountPaidCents, invoice.currency)}</strong></span>{invoice.customerEmail && <span><small>Billed to</small><strong>{invoice.customerEmail}</strong></span>}<span><small>Payment</small><strong>Verified by Stripe</strong></span></div>
        {actionError && <p className="auth-error" role="alert">{actionError}</p>}
        {notice && <div className="billing-receipt-notice" role="status"><Check size={14} /> {notice}</div>}
        <div className="billing-receipt-actions"><button type="button" className="billing-outline-button" disabled={preparingPdf} onClick={() => void download()}><Download size={14} /> {preparingPdf ? "Preparing PDF…" : "Download"}</button><button type="button" className="add-product-button" disabled={sharing} onClick={() => void share()}><Share2 size={14} /> Share</button></div>
      </>}
    </section>
  </div>, document.querySelector(".dashboard-theme") || document.body);
}
