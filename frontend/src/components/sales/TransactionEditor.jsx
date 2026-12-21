export default function TransactionEditor({
  editorType,
  editingId,
  setEditorType,
  draft,
  setDraft,
  contacts,
  products,
  updateDraftLine,
  addDraftLine,
  draftTotal,
  error,
  busy,
  onSubmit,
  formatRupees,
}) {
  if (!editorType) return null;

  return (
    <div className="overlay transaction-overlay">
      <form className="modal transaction-form" onSubmit={onSubmit}>
        <div className="product-modal-heading">
          <div><h2>{editingId ? "Edit" : "Create"} {editorType === "sales" ? "Sales Invoice" : "Purchase Bill"}</h2><p>Stock and invoice records are saved atomically.</p></div>
          <button type="button" onClick={() => setEditorType(null)}>×</button>
        </div>
        <div className="business-profile-grid">
          <label>{editorType === "sales" ? "Customer" : "Supplier"}
            <select required value={draft.contactId} onChange={(event) => setDraft((current) => ({ ...current, contactId: event.target.value }))}>
              <option value="">Select contact</option>
              {contacts.map((contact) => <option key={String(contact.id)} value={String(contact.id)}>{String(contact.name)}</option>)}
            </select>
          </label>
          <label>{editorType === "sales" ? "Invoice number" : "Bill number"} (optional)
            <input maxLength={64} value={draft.invoiceNumber} onChange={(event) => setDraft({ ...draft, invoiceNumber: event.target.value })} />
          </label>
          <label>Date<input type="date" required value={draft.date} onChange={(event) => setDraft({ ...draft, date: event.target.value })} /></label>
          <label>Payment method<select value={draft.paymentMethod} onChange={(event) => setDraft({ ...draft, paymentMethod: event.target.value })}>
            <option value="cash">Cash</option><option value="upi">UPI (manual)</option><option value="card">Card (manual)</option><option value="net-banking">Net banking</option><option value="other">Other</option>
          </select></label>
          {editorType === "sales" && <label>Delivery status<select value={draft.deliveryStatus} onChange={(event) => setDraft({ ...draft, deliveryStatus: event.target.value })}>
            <option value="pending">Pending</option><option value="packed">Packed</option><option value="shipped">Shipped</option><option value="delivered">Delivered</option><option value="cancelled">Cancelled</option>
          </select></label>}
          <label>Billing address<textarea rows={2} value={draft.billingAddress} onChange={(event) => setDraft({ ...draft, billingAddress: event.target.value })} /></label>
          {editorType === "sales" && <label>Delivery address<textarea rows={2} value={draft.deliveryAddress} onChange={(event) => setDraft({ ...draft, deliveryAddress: event.target.value })} /></label>}
          <label>{editingId ? "Paid amount (fixed)" : "Paid amount"} (₹)
            <input type="number" min="0" step="0.01" value={draft.paidAmount} disabled={draft.paidPaise !== null} onChange={(event) => setDraft({ ...draft, paidAmount: event.target.value })} />
          </label>
          <label>Notes<textarea rows={2} value={draft.notes} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} /></label>
        </div>
        <div className="invoice-line-editor">
          <h3>Products</h3>
          {draft.items.map((item, index) => <div className="invoice-line-row" key={`line-${index}`}>
            <label>Product<select required value={item.productId} onChange={(event) => {
              const product = products.find((candidate) => candidate.id === event.target.value);
              const pricePaise = editorType === "sales"
                ? Number(product?.discount_price_paise ?? product?.unit_price_paise ?? 0)
                : Number(product?.purchase_price_paise || product?.unit_price_paise || 0);
              updateDraftLine(index, {
                productId: event.target.value,
                unitPrice: (pricePaise / 100).toFixed(2),
                gstRate: String(product?.gst_rate ?? 0),
              });
            }}>
              <option value="">Select product</option>
              {products.map((product) => <option key={String(product.id)} value={String(product.id)}>
                {String(product.name)} · Stock {String(product.stock_quantity ?? "—")}
              </option>)}
            </select></label>
            <label>Qty<input required type="number" min="0.001" step="any" value={item.quantity} onChange={(event) => updateDraftLine(index, { quantity: event.target.value })} /></label>
            <label>Rate ₹<input required type="number" min="0" step="0.01" value={item.unitPrice} onChange={(event) => updateDraftLine(index, { unitPrice: event.target.value })} /></label>
            <label>Discount ₹<input type="number" min="0" step="0.01" value={item.discount} onChange={(event) => updateDraftLine(index, { discount: event.target.value })} /></label>
            <label>GST %<input type="number" min="0" max="100" step="0.01" value={item.gstRate} onChange={(event) => updateDraftLine(index, { gstRate: event.target.value })} /></label>
            <button type="button" aria-label="Remove line" disabled={draft.items.length === 1}
              onClick={() => setDraft((current) => ({ ...current, items: current.items.filter((_, lineIndex) => lineIndex !== index) }))}>×</button>
          </div>)}
          <button type="button" className="secondary-button" onClick={addDraftLine}>+ Add product line</button>
          <div className="transaction-total"><span>Calculated total incl. GST</span><strong>{formatRupees(draftTotal)}</strong></div>
        </div>
        {error && <div className="form-error" role="alert">{error}</div>}
        <div className="modal-actions">
          <button type="button" onClick={() => setEditorType(null)}>Cancel</button>
          <button className="primary" disabled={busy}>{busy ? "Saving…" : editingId ? "Save Changes" : "Generate Bill"}</button>
        </div>
      </form>
    </div>
  );
}
