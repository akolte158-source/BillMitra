import { useEffect, useState } from "react";
import { apiFetch, API_BASE } from "../../services/api.js";

function BusinessLogo() {
  const [source, setSource] = useState("");

  useEffect(() => {
    let active = true;
    let objectUrl = "";
    apiFetch(`${API_BASE}/business/logo`)
      .then(async (response) => {
        if (!response.ok) return null;
        return response.blob();
      })
      .then((blob) => {
        if (!blob) return;
        objectUrl = URL.createObjectURL(blob);
        if (active) setSource(objectUrl);
        else URL.revokeObjectURL(objectUrl);
      })
      .catch(() => undefined);
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, []);

  return source ? <img className="invoice-logo" src={source} alt="Business logo" /> : null;
}

export default function InvoicePreview({
  invoice,
  onClose,
  onDownloadPdf,
  onLaunchRazorpay,
  onRecordPayment,
  busy,
  formatRupees,
}) {
  if (!invoice) return null;
  const data = invoice.invoice;
  const invoiceDate = (value) => {
    const date = new Date(Number(value));
    return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString("en-IN");
  };

  return (
    <div className="overlay invoice-overlay">
      <article className="invoice-preview">
        <div className="invoice-toolbar">
          <button onClick={onClose}>Close</button>
          <button onClick={onDownloadPdf}>Download PDF</button>
          <button onClick={() => window.print()}>Print Bill</button>
          {Number(data.balance_paise ?? 0) > 0 && data.status !== "void" &&
            <button className="primary" onClick={onLaunchRazorpay} disabled={busy}>Pay with Razorpay</button>}
          {Number(data.balance_paise ?? 0) > 0 && data.status !== "void" &&
            <button onClick={onRecordPayment}>Record Payment</button>}
        </div>
        <div className="invoice-paper">
          <div className="invoice-business">
            <BusinessLogo />
            <div>
              <h1>{String(data.business_name ?? "Business")}</h1>
              <p>{String(data.business_address ?? "")}</p>
              <p>{[data.business_phone, data.business_email, data.business_gstin].filter(Boolean).map(String).join(" · ")}</p>
            </div>
          </div>
          <div className="invoice-meta">
            <div><h2>{data.invoice_type === "purchases" ? "PURCHASE BILL" : "TAX INVOICE"}</h2><strong>{String(data.invoice_number)}</strong><span>{invoiceDate(data.invoice_date)}</span></div>
            <div>
              <b>{data.invoice_type === "purchases" ? "Supplier" : "Customer"}</b>
              <span>{String(data.invoice_type === "purchases" ? data.supplier_name ?? "—" : data.customer_name ?? "—")}</span>
              <span>{String(data.invoice_type === "purchases" ? data.supplier_address ?? "—" : data.customer_address ?? "—")}</span>
            </div>
          </div>
          {Boolean(data.delivery_address) && <p className="invoice-delivery"><b>Delivery address:</b> {String(data.delivery_address)}</p>}
          <div className="data-panel responsive-table"><table>
            <thead><tr><th>Product</th><th>SKU</th><th>Qty</th><th>Rate</th><th>Discount</th><th>GST</th><th>Total</th></tr></thead>
            <tbody>{invoice.items.map((item) => <tr key={String(item.id)}>
              <td>{String(item.product_name)}</td><td>{String(item.sku ?? "—")}</td>
              <td>{String(item.quantity)} {String(item.unit ?? "")}</td>
              <td>{formatRupees(Number(item.unit_price_paise))}</td>
              <td>{formatRupees(Number(item.discount_paise ?? 0))}</td>
              <td>{Number(item.gst_rate ?? 0)}%</td><td>{formatRupees(Number(item.total_paise))}</td>
            </tr>)}</tbody>
          </table></div>
          <div className="invoice-totals">
            <p>Subtotal + GST total <strong>{formatRupees(Number(data.total_paise ?? 0))}</strong></p>
            <p>Paid <strong>{formatRupees(Number(data.paid_paise ?? 0))}</strong></p>
            <p>Due <strong>{formatRupees(Number(data.balance_paise ?? 0))}</strong></p>
            <b>Status: {String(data.status)}</b>
          </div>
          {Boolean(data.notes) && <p>Notes: {String(data.notes)}</p>}
          <div className="invoice-signature"><span>Customer / Supplier signature</span><span>Authorized signature</span></div>
        </div>
      </article>
    </div>
  );
}
