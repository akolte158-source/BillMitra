import { LocalImagePreview, ProductImage } from "../common/ProductImage.jsx";

export default function ProductDialogs({
  dialog,
  onClose,
  onCancel,
  categories,
  imageKeys,
  setImageKeys,
  imageFiles,
  setImageFiles,
  history,
  error,
  busy,
  onSaveProduct,
  onSaveStockAdjustment,
}) {
  if (!dialog) return null;

  return (
    <div className="overlay product-overlay">
      {dialog.kind === "form" ? <form className="modal product-form-modal" onSubmit={onSaveProduct}>
        <div className="product-modal-heading">
          <div><h2>{dialog.product ? "Edit Product" : "Add Product"}</h2><p>Product data is saved to your business inventory.</p></div>
          <button type="button" aria-label="Close product form" onClick={onClose}>×</button>
        </div>
        <div className="product-form-grid">
          <label>Product Name<input name="name" required maxLength={160} defaultValue={String(dialog.product?.name ?? "")} /></label>
          <label>Product SKU / Code<input name="sku" maxLength={64} defaultValue={String(dialog.product?.sku ?? "")} /></label>
          <label>Product Category<select name="categoryId" defaultValue={String(dialog.product?.category_id ?? "")}>
            <option value="">Uncategorized</option>{categories.map((category) => <option key={String(category.id)} value={String(category.id)}>{String(category.name)}</option>)}
          </select></label>
          <label>Brand Name<input name="brand" maxLength={100} defaultValue={String(dialog.product?.brand ?? "")} /></label>
          <label className="product-description-field">Product Description<textarea name="description" rows={3} maxLength={5000} defaultValue={String(dialog.product?.description ?? "")} /></label>
          <label>Purchase Price (₹)<input name="purchasePrice" type="number" min="0" step="0.01" required defaultValue={(Number(dialog.product?.purchase_price_paise ?? 0) / 100).toFixed(2)} /></label>
          <label>Selling Price (₹)<input name="sellingPrice" type="number" min="0" step="0.01" required defaultValue={(Number(dialog.product?.unit_price_paise ?? 0) / 100).toFixed(2)} /></label>
          <label>Discount Price (₹)<input name="discountPrice" type="number" min="0" step="0.01" defaultValue={dialog.product?.discount_price_paise == null ? "" : (Number(dialog.product.discount_price_paise) / 100).toFixed(2)} /></label>
          {!dialog.product && <label>Available Stock Quantity<input name="openingQuantity" type="number" min="0" step="any" defaultValue="0" /></label>}
          <label>Unit<input name="unit" list="product-unit-options" required defaultValue={String(dialog.product?.unit ?? "Piece")} /><datalist id="product-unit-options">
            <option value="Piece" /><option value="Kg" /><option value="Gram" /><option value="Liter" /><option value="Milliliter" /><option value="Box" /><option value="Pack" /><option value="Meter" /><option value="Dozen" />
          </datalist></label>
          <label>Barcode<input name="barcode" maxLength={128} defaultValue={String(dialog.product?.barcode ?? "")} /></label>
          <label>Product Status<select name="status" defaultValue={dialog.product?.active === 0 || dialog.product?.active === false ? "inactive" : "active"}>
            <option value="active">Active</option><option value="inactive">Inactive</option>
          </select></label>
          <label>GST Rate (%)<input name="gstRate" type="number" min="0" max="100" step="0.01" defaultValue={String(dialog.product?.gst_rate ?? 0)} /></label>
          <label>Low Stock Alert At<input name="lowStockThreshold" type="number" min="0" step="any" defaultValue={String(dialog.product?.low_stock_threshold ?? 5)} /></label>
        </div>
        <label className="product-upload-field">Product Images (up to 5, JPEG/PNG/WebP)<input name="images" type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(event) => setImageFiles(Array.from(event.currentTarget.files ?? []))} /></label>
        {(imageKeys.length > 0 || imageFiles.length > 0) && <div className="product-image-previews">
          {imageKeys.map((key) => <div className="product-image-preview" key={key}>
            <ProductImage imageKey={key} alt="Product image" />
            <button type="button" onClick={() => setImageKeys((current) => current.filter((item) => item !== key))}>Remove</button>
          </div>)}
          {imageFiles.map((file, index) => <div className="product-image-preview" key={`${file.name}-${index}`}>
            <LocalImagePreview file={file} />
            <button type="button" onClick={() => setImageFiles((current) => current.filter((_, fileIndex) => fileIndex !== index))}>Remove</button>
          </div>)}
        </div>}
        {error && <div className="form-error" role="alert">{error}</div>}
        <div className="modal-actions">
          <button type="button" onClick={onCancel}>Cancel</button>
          <button className="primary" type="submit" disabled={busy}>{busy ? "Saving…" : dialog.product ? "Save Changes" : "Save Product"}</button>
        </div>
      </form> : dialog.kind === "stock" ? <form className="modal product-action-modal" onSubmit={onSaveStockAdjustment}>
        <h2>Adjust Stock</h2>
        <p><b>{String(dialog.product.name)}</b> · Current stock: {Number(dialog.product.stock_quantity ?? 0)} {String(dialog.product.unit ?? "Piece")}</p>
        <label>Adjustment<select name="direction"><option value="add">Add stock</option><option value="remove">Remove stock</option></select></label>
        <label>Quantity<input name="quantity" type="number" min="0.001" step="any" required /></label>
        <label>Reason / Note<input name="notes" maxLength={500} placeholder="Optional reference or reason" /></label>
        {error && <div className="form-error" role="alert">{error}</div>}
        <div className="modal-actions"><button type="button" onClick={onClose}>Cancel</button><button className="primary" type="submit" disabled={busy}>{busy ? "Saving…" : "Save Adjustment"}</button></div>
      </form> : <section className="modal product-history-modal">
        <div className="product-modal-heading">
          <div><h2>Stock History</h2><p>{String(dialog.product.name)}</p></div>
          <button type="button" aria-label="Close stock history" onClick={onClose}>×</button>
        </div>
        <div className="data-panel"><table>
          <thead><tr><th>Date</th><th>Movement</th><th>Quantity</th><th>Note</th></tr></thead>
          <tbody>{history.length ? history.map((item) => <tr key={String(item.id)}>
            <td>{new Date(Number(item.created_at)).toLocaleString()}</td>
            <td>{String(item.movement_type ?? "—")}</td>
            <td>{Number(item.quantity) > 0 ? "+" : ""}{Number(item.quantity)} {String(dialog.product.unit ?? "Piece")}</td>
            <td>{String(item.notes ?? item.reference_id ?? "—")}</td>
          </tr>) : <tr><td className="empty-table" colSpan={4}>No stock movements recorded.</td></tr>}</tbody>
        </table></div>
        <div className="modal-actions"><button className="primary" type="button" onClick={onClose}>Close</button></div>
      </section>}
    </div>
  );
}
