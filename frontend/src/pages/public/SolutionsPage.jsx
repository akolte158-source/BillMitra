const businesses = [
  "General stores", "Kirana stores", "Grocery stores", "Supermarkets", "Medical stores",
  "Electronics shops", "Clothing stores", "Mobile shops", "Hardware stores",
  "Restaurants and cafes", "Wholesale businesses", "Retail businesses", "Distributors",
  "Small and medium enterprises",
];

export default function SolutionsPage() {
  return (
    <main className="public-inner">
      <section className="public-page-hero"><span className="public-eyebrow">BUSINESS SOLUTIONS</span><h1>Flexible workflows for different businesses</h1><p>BillMitra's billing, inventory, customer, supplier, and reporting tools can support many day-to-day business workflows.</p></section>
      <section className="public-section"><div className="public-feature-grid">{businesses.map((name, index) => <article className="public-feature-card" key={name}><span className="feature-icon">{String(index + 1).padStart(2, "0")}</span><h3>{name}</h3><p>Manage available product, sales, stock, customer, and reporting workflows in one place. Confirm business-specific requirements before adoption.</p></article>)}</div></section>
      <section className="public-solutions"><div><span className="public-eyebrow">GET STARTED</span><h2>See if BillMitra fits your workflow.</h2><p>Contact KOLTE GROUP to discuss your business needs and current plan availability.</p></div><a className="public-cta" href="/contact">Contact us</a></section>
    </main>
  );
}
