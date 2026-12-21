export default function POSPage({
  token,
  productOptions,
  posProduct,
  setPosProduct,
  posQuantity,
  setPosQuantity,
  scannerOpen,
  videoRef,
  onToggleScanner,
  onCheckout,
  busy,
  formatRupees,
}) {
  const selectedProduct = productOptions.find((product) => product.id === posProduct);
  const price = Number(selectedProduct?.discount_price_paise ?? selectedProduct?.unit_price_paise ?? 0);
  const gstRate = Number(selectedProduct?.gst_rate ?? 0);
  const estimatedTotal = price * posQuantity * (1 + gstRate / 100);

  return (
    <>
      <div className="heading"><div><h1>POS (Billing)</h1><p>Create and calculate a live sale</p></div></div>
      {!token && <div className="notice">Sign in to bill products from your store.</div>}
      <section className="pos-page">
        <div className="pos-product-controls">
          <select aria-label="Select product" value={posProduct} onChange={(event) => setPosProduct(event.target.value)}>
            <option value="">Search or select a product</option>
            {productOptions.map((product) => <option key={String(product.id)} value={String(product.id)}>
              {String(product.name)} · {formatRupees(Number(product.discount_price_paise ?? product.unit_price_paise ?? 0))}
            </option>)}
          </select>
          <input type="number" min="1" value={posQuantity} onChange={(event) => setPosQuantity(Number(event.target.value))} aria-label="Quantity" />
          <button className="scan-button" type="button" onClick={onToggleScanner}>
            {scannerOpen ? "Stop camera" : "Scan barcode"}
          </button>
        </div>
        {scannerOpen && <video ref={videoRef} className="scanner-video" muted playsInline aria-label="Camera barcode scanner" />}
        <div className="pos-preview"><span>Estimated total</span><b>{formatRupees(estimatedTotal)}</b></div>
        <button className="primary" disabled={!token || !posProduct || posQuantity < 1 || busy} onClick={onCheckout}>
          {busy ? "Saving…" : "Complete sale"}
        </button>
      </section>
    </>
  );
}
