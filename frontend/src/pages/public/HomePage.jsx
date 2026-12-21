const featureCards = [
  ["Billing and POS", "Create sales using the existing product catalog and transaction workflow."],
  ["Inventory", "Manage products, prices, stock levels, and inventory movements."],
  ["Accounting", "Review business accounts and transaction-linked accounting records."],
  ["GST", "View GST-related invoice information and reports from business records."],
  ["Customers and suppliers", "Keep customer and supplier records connected to transactions."],
  ["Business reports", "Explore sales, purchase, inventory, and GST reports using available data."],
];

export default function HomePage({ onLogin, onDashboard, authenticated }) {
  return (
    <main>
      <section className="public-hero">
        <div className="public-hero-copy">
          <span className="public-eyebrow"><span /> SMART BUSINESS MANAGEMENT</span>
          <h1>Smart Billing. Simple Accounting. <em>Better Business.</em></h1>
          <p>Manage billing, inventory, GST, accounting, customers and your complete business operations with BillMitra — one powerful business management solution.</p>
          <div className="public-hero-actions">
            <button className="public-cta" onClick={authenticated ? onDashboard : onLogin}>Get Started</button>
            <a className="public-secondary" href="/features">Explore Features</a>
            <a className="public-secondary" href="/pricing">View Pricing</a>
          </div>
        </div>
        <div className="public-preview-wrap" aria-label="Honest product dashboard preview">
          <div className="public-preview-window">
            <div className="preview-top"><b>BillMitra workspace</b><span className="preview-dot" /></div>
            <div className="preview-welcome"><div><small>BUSINESS OVERVIEW</small><b>Your business at a glance</b></div><span className="preview-date">Your live account data</span></div>
            <div className="preview-stats">
              {["Sales", "Inventory", "Customers"].map((item) => <div key={item}><small>{item}</small><b>—</b><span>Shown after sign in</span></div>)}
            </div>
            <div className="preview-panels"><div className="preview-chart"><b>Sales overview</b><div className="preview-chart-area">Live sales data appears in your workspace</div></div><div className="preview-activity"><b>Recent bills</b><span>Business records are private to your account</span></div></div>
          </div>
        </div>
      </section>
      <section className="public-section">
        <div className="public-section-heading"><span className="public-eyebrow">PRODUCT OVERVIEW</span><h2>Connected tools for everyday work</h2><p>Explore the BillMitra capabilities available to support your business workflows.</p></div>
        <div className="public-feature-grid">{featureCards.map(([title, body], index) => <article className="public-feature-card" key={title}><span className="feature-icon">{String(index + 1).padStart(2, "0")}</span><h3>{title}</h3><p>{body}</p></article>)}</div>
      </section>
      <section className="public-solutions"><div><span className="public-eyebrow">HOW BILLMITRA WORKS</span><h2>One workspace for store operations.</h2><p>Set up your business, manage records, create transactions and review available reports from one workspace.</p></div><button className="public-cta" onClick={authenticated ? onDashboard : onLogin}>Explore the workspace</button></section>
      <section className="public-pricing"><span className="public-eyebrow">PLANS</span><h2>Choose a plan that fits your business</h2><p>Plan pricing is administrator-configured. Contact us for current availability and pricing.</p><a className="public-secondary" href="/pricing">View Pricing</a></section>
      <section className="public-about"><div><span className="public-eyebrow">ABOUT BILLMITRA</span><h2>Business tools, brought together.</h2></div><p>BillMitra is a smart billing and accounting solution by KOLTE GROUP, bringing available business workflows into one workspace.</p></section>
    </main>
  );
}
