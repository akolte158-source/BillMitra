import KPICard from "../../components/dashboard/KPICard.jsx";
import SalesOverview from "../../components/dashboard/SalesOverview.jsx";
import RecentBills from "../../components/dashboard/RecentBills.jsx";
import InventorySummary from "../../components/dashboard/InventorySummary.jsx";
import AccountingOverview from "../../components/dashboard/AccountingOverview.jsx";
import GSTReports from "../../components/dashboard/GSTReports.jsx";

export default function DashboardPage({
  dashboard,
  authenticated,
  stats,
  period,
  setPeriod,
  formatRupees,
  onAddProduct,
  onRefresh,
  onNavigate,
}) {
  return (
    <>
      <div className="heading">
        <div><h1>Dashboard</h1><p>Your business at a glance</p></div>
        <div className="heading-actions">
          <button className="primary" onClick={onAddProduct}>+ Add Product</button>
          <select className="period" value={period} onChange={(event) => setPeriod(event.target.value)} aria-label="Dashboard period">
            <option>This Month</option><option>This Quarter</option><option>This Year</option>
          </select>
          <button className="primary" onClick={onRefresh}>Refresh</button>
        </div>
      </div>
      {!authenticated && <div className="notice">Sign in to load live business data. No sample or placeholder financial figures are shown.</div>}
      <div className="stats">{stats.map((item) => <KPICard item={item} key={item.label} />)}</div>
      <div className="product-stat-grid">
        <article><small>Total Products</small><strong>{dashboard?.productStats.total ?? "—"}</strong></article>
        <article><small>Active Products</small><strong>{dashboard?.productStats.active ?? "—"}</strong></article>
        <article className="warning"><small>Low Stock</small><strong>{dashboard?.productStats.lowStock ?? "—"}</strong></article>
        <article className="danger"><small>Out of Stock</small><strong>{dashboard?.productStats.outOfStock ?? "—"}</strong></article>
        <article><small>Inventory Value</small><strong>{dashboard ? formatRupees(dashboard.productStats.inventoryValuePaise) : "—"}</strong></article>
        <article><small>Total Stock</small><strong>{dashboard ? dashboard.stockQuantity.toLocaleString("en-IN") : "—"}</strong></article>
      </div>
      <div className="dashboard-grid">
        <SalesOverview period={period} />
        <RecentBills invoices={dashboard?.recentInvoices} formatRupees={formatRupees} onViewAll={() => onNavigate("Invoices")} />
        <section className="panel">
          <div className="panel-title"><h2>▤ &nbsp;Recent Sales</h2><button className="link-button" onClick={() => onNavigate("Sales")}>View all →</button></div>
          {dashboard?.recentSales.length
            ? dashboard.recentSales.map((sale) => <div className="invoice-row" key={String(sale.id)}><b>{String(sale.reference)}</b><span>{formatRupees(Number(sale.total_paise ?? 0))}</span><small>{String(sale.contact_name ?? "—")}</small></div>)
            : <div className="empty-list">No sales recorded.</div>}
        </section>
        <section className="panel">
          <div className="panel-title"><h2>▣ &nbsp;Recent Purchases</h2><button className="link-button" onClick={() => onNavigate("Purchase")}>View all →</button></div>
          {dashboard?.recentPurchases.length
            ? dashboard.recentPurchases.map((purchase) => <div className="invoice-row" key={String(purchase.id)}><b>{String(purchase.reference)}</b><span>{formatRupees(Number(purchase.total_paise ?? 0))}</span><small>{String(purchase.contact_name ?? "—")}</small></div>)
            : <div className="empty-list">No purchases recorded.</div>}
        </section>
        <InventorySummary dashboard={dashboard} onManage={() => onNavigate("Inventory")} onAdd={onAddProduct} />
        <AccountingOverview onView={() => onNavigate("Accounts")} />
        <section className="panel quick-pos"><div className="panel-title"><h2>POS (Billing)</h2></div><button className="pos-launch" onClick={() => onNavigate("POS (Billing)")}>Open Point of Sale</button></section>
        <GSTReports onNavigate={() => onNavigate("GST & Reports")} />
      </div>
    </>
  );
}
