export default function InventorySummary({ dashboard, onManage, onAdd }) {
  return (
    <section className="panel">
      <div className="panel-title"><h2>◇ &nbsp;Inventory Summary</h2><button className="link-button" onClick={onManage}>Manage products →</button></div>
      <div className="inventory-count"><strong>{dashboard?.productStats.total ?? "—"}</strong><span>Products in catalog</span></div>
      <div className="empty-list">{dashboard ? `${dashboard.productStats.lowStock} low stock · ${dashboard.productStats.outOfStock} out of stock` : "Inventory metrics load with your business data."}</div>
      <button className="link-button product-add-inline" onClick={onAdd}>+ Add Product</button>
    </section>
  );
}
