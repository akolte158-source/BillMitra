const categories = [
  ["Billing and POS", "Create sales from your product catalog, calculate transaction totals, and manage invoices. Barcode support and payment capabilities depend on the configured device and gateway."],
  ["Inventory", "Manage product details, pricing, categories, stock levels, low-stock thresholds, stock adjustments, and movement history."],
  ["Accounting", "Review accounts and transaction-linked journal records. Advanced voucher workflows and statutory reports should be verified before business reliance."],
  ["GST", "View GST rates and GST-related invoice and reporting information. BillMitra does not claim to file returns with government portals."],
  ["Customers and suppliers", "Manage contact records and connect them with sales or purchase transactions."],
  ["Reports", "Use available reports for sales, purchase, expenses, stock, GST, customers, and suppliers, based on stored business data."],
  ["Online business", "Online-store, order, shipping, returns, and review workflows may require further implementation or configuration."],
];

export default function FeaturesPage() {
  return (
    <main className="public-inner">
      <section className="public-page-hero"><span className="public-eyebrow">BILLMITRA FEATURES</span><h1>Tools for your day-to-day business</h1><p>Explore the current feature areas. Availability depends on your account configuration; features are not represented as complete where further work is required.</p></section>
      <section className="public-section"><div className="public-feature-grid">{categories.map(([title, description], index) => <article className="public-feature-card" key={title}><span className="feature-icon">{String(index + 1).padStart(2, "0")}</span><h3>{title}</h3><p>{description}</p></article>)}</div></section>
    </main>
  );
}
