import { getFirstProductImage, ProductImage } from "../../components/common/ProductImage.jsx";

export default function InventoryPage({
  records,
  token,
  search,
  setSearch,
  productCategories,
  productCategoryFilter,
  setProductCategoryFilter,
  productSort,
  setProductSort,
  onAddProduct,
  onEditProduct,
  onAdjustStock,
  onViewHistory,
  onDeleteProduct,
  formatRupees,
}) {
  const visibleProducts = records
    .filter((record) => JSON.stringify(record).toLowerCase().includes(search.toLowerCase()))
    .filter((record) => productCategoryFilter === "all" || String(record.category_id ?? "") === productCategoryFilter)
    .sort((left, right) => {
      if (productSort === "price-asc") return Number(left.unit_price_paise ?? 0) - Number(right.unit_price_paise ?? 0);
      if (productSort === "price-desc") return Number(right.unit_price_paise ?? 0) - Number(left.unit_price_paise ?? 0);
      if (productSort === "stock-asc") return Number(left.stock_quantity ?? 0) - Number(right.stock_quantity ?? 0);
      if (productSort === "stock-desc") return Number(right.stock_quantity ?? 0) - Number(left.stock_quantity ?? 0);
      return String(left.name ?? "").localeCompare(String(right.name ?? ""));
    });

  return (
    <>
      <div className="heading">
        <div><h1>Product &amp; Inventory Management</h1><p>Manage your catalog, pricing, images and live stock.</p></div>
        <button className="primary" onClick={onAddProduct}>+ Add Product</button>
      </div>
      <div className="product-stat-grid">
        <article><small>Total Products</small><strong>{records.length}</strong></article>
        <article><small>Active Products</small><strong>{records.filter((record) => record.active === 1 || record.active === true).length}</strong></article>
        <article className="warning"><small>Low Stock</small><strong>{records.filter((record) => Number(record.stock_quantity ?? 0) > 0 && Number(record.stock_quantity ?? 0) <= Number(record.low_stock_threshold ?? 5)).length}</strong></article>
        <article className="danger"><small>Out of Stock</small><strong>{records.filter((record) => Number(record.stock_quantity ?? 0) <= 0).length}</strong></article>
        <article><small>Inventory Value</small><strong>{formatRupees(records.reduce((total, record) => total + Number(record.purchase_price_paise ?? 0) * Math.max(0, Number(record.stock_quantity ?? 0)), 0))}</strong></article>
      </div>
      <div className="product-toolbar">
        <input aria-label="Search products" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name, SKU, barcode or brand…" />
        <select aria-label="Filter by category" value={productCategoryFilter} onChange={(event) => setProductCategoryFilter(event.target.value)}>
          <option value="all">All categories</option>
          {productCategories.map((category) => <option key={String(category.id)} value={String(category.id)}>{String(category.name)}</option>)}
        </select>
        <select aria-label="Sort products" value={productSort} onChange={(event) => setProductSort(event.target.value)}>
          <option value="name">Sort: Name</option><option value="price-asc">Price: Low to high</option>
          <option value="price-desc">Price: High to low</option><option value="stock-asc">Stock: Low to high</option>
          <option value="stock-desc">Stock: High to low</option>
        </select>
      </div>
      <section className="data-panel product-table-wrap">
        <table className="product-table">
          <thead><tr><th>Product</th><th>Category</th><th>Purchase</th><th>Selling</th><th>Discount</th><th>Available Stock</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>{visibleProducts.length ? visibleProducts.map((product) => {
            const quantity = Number(product.stock_quantity ?? 0);
            const active = product.active === 1 || product.active === true;
            const stockLabel = quantity <= 0 ? "Out of stock" : quantity <= Number(product.low_stock_threshold ?? 5) ? "Low stock" : "In stock";
            return <tr key={String(product.id)}>
              <td><div className="product-cell"><ProductImage imageKey={getFirstProductImage(product.images_json)} alt={String(product.name)} /><span><b>{String(product.name)}</b><small>SKU {String(product.sku ?? "—")} · {String(product.brand ?? "No brand")}</small></span></div></td>
              <td>{String(product.category_name ?? "Uncategorized")}</td>
              <td>{formatRupees(Number(product.purchase_price_paise ?? 0))}</td>
              <td>{formatRupees(Number(product.unit_price_paise ?? 0))}</td>
              <td>{product.discount_price_paise == null ? "—" : formatRupees(Number(product.discount_price_paise))}</td>
              <td><b>{quantity.toLocaleString("en-IN")} {String(product.unit ?? "Piece")}</b><small className={`stock-label ${quantity <= 0 ? "out" : quantity <= Number(product.low_stock_threshold ?? 5) ? "low" : ""}`}>{stockLabel}</small></td>
              <td><span className={`product-status ${active ? "active" : "inactive"}`}>{active ? "Active" : "Inactive"}</span></td>
              <td><div className="product-actions">
                <button onClick={() => onEditProduct(product)}>Edit</button>
                <button onClick={() => onAdjustStock(product)}>Adjust stock</button>
                <button onClick={() => onViewHistory(product)}>History</button>
                {active && <button className="delete-action" onClick={() => onDeleteProduct(product)}>Delete</button>}
              </div></td>
            </tr>;
          }) : <tr><td colSpan={8} className="empty-table">{token ? "No products match your search. Add your first product to begin." : "Sign in to manage products."}</td></tr>}
          </tbody>
        </table>
      </section>
    </>
  );
}
