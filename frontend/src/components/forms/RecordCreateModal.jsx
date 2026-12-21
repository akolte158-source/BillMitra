export default function RecordCreateModal({ page, moduleName, productOptions, formatRupees, onClose, onSubmit }) {
  return (
    <div className="overlay">
      <form className="modal" onSubmit={onSubmit}>
        <h2>Add {moduleName}</h2>
        {page === "Inventory" ? <>
          <label>Name<input name="name" required /></label>
          <label>SKU<input name="sku" /></label>
          <label>Price (₹)<input name="unitPrice" type="number" min="0" step="0.01" required /></label>
          <label>Opening stock<input name="openingQuantity" type="number" min="0" step="any" defaultValue="0" /></label>
          <label>GST %<input name="gstRate" type="number" min="0" max="100" defaultValue="0" /></label>
        </> : page === "Customers" || page === "Suppliers" ? <>
          <label>Name<input name="name" required /></label>
          <label>Phone<input name="phone" /></label>
          <label>Email<input name="email" type="email" /></label>
          <label>GSTIN<input name="gstin" /></label>
        </> : page === "Sales" || page === "Purchase" ? <>
          <label>Product<select name="productId" required defaultValue="">
            <option value="" disabled>Select product</option>
            {productOptions.map((product) => <option key={String(product.id)} value={String(product.id)}>
              {String(product.name)} · {formatRupees(Number(product.unit_price_paise ?? 0))}
            </option>)}
          </select></label>
          <label>Quantity<input name="quantity" type="number" min="1" step="1" defaultValue="1" required /></label>
        </> : page === "Accounts" ? <>
          <label>Account name<input name="name" required /></label>
          <label>Account code<input name="accountCode" required /></label>
          <label>Account type<select name="accountType">
            <option value="asset">Asset</option><option value="liability">Liability</option><option value="equity">Equity</option><option value="income">Income</option><option value="expense">Expense</option>
          </select></label>
        </> : page === "Users" ? <>
          <label>Name<input name="name" required /></label>
          <label>Email<input name="email" type="email" autoComplete="username" required /></label>
          <label>Temporary password<input name="password" type="password" autoComplete="new-password" minLength={12} required /></label>
          <label>Role<select name="role"><option value="staff">Staff</option><option value="admin">Admin</option></select></label>
        </> : page === "Categories" ? <label>Category name<input name="name" required /></label>
          : page === "Expenses" ? <>
            <label>Description<input name="description" required /></label>
            <label>Amount (₹)<input name="amount" type="number" min="0" step="0.01" required /></label>
          </> : null}
        <div className="modal-actions">
          <button type="button" onClick={onClose}>Cancel</button>
          <button className="primary" type="submit">Save</button>
        </div>
      </form>
    </div>
  );
}
