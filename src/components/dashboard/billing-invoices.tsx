"use client";
import { errorMessage } from "@/lib/errors";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Download, FileText } from "lucide-react";
import { api } from "@/lib/api";
import { invoiceMoney, type InvoicePage } from "@/lib/invoices";
import { useStoreResource } from "@/hooks/use-store-resource";

const InvoiceReceipt = dynamic(() => import("./invoice-receipt"), {
  loading: () => <p role="status">Loading receipt…</p>,
});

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
    } catch (error) { if (!controller.signal.aborted) setMoreError(errorMessage(error, "Unable to load more invoices.")); }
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
