export default function AboutUsPage() {
  return (
    <main className="public-inner">
      <section className="public-page-hero"><span className="public-eyebrow">ABOUT US</span><h1>BillMitra by KOLTE GROUP</h1><p>Smart Billing &amp; Accounting Solution for Your Business.</p></section>
      <section className="public-about-grid">
        <article><h2>About BillMitra</h2><p>BillMitra brings available billing, inventory, accounting, and reporting workflows into a business workspace.</p></article>
        <article><h2>Our mission</h2><p>Make everyday business records and workflows more straightforward to manage.</p></article>
        <article><h2>Our vision</h2><p>Provide a connected business management workspace that can adapt to operational needs.</p></article>
        <article><h2>Our approach</h2><p>Keep business data connected across the product's available billing, inventory, and reporting workflows.</p></article>
        <article><h2>Technology and security</h2><p>The current project uses React and Vite with a Hono API on Cloudflare Workers and D1. Security controls should be assessed against each deployment configuration.</p></article>
        <article><h2>Kolte Group</h2><p>BillMitra is presented by Kolte Web Development Agency / KOLTE GROUP.</p></article>
      </section>
      <section className="public-solutions"><div><span className="public-eyebrow">CONTACT</span><h2>Want to know more?</h2><p>Get in touch with KOLTE GROUP about BillMitra.</p></div><a className="public-cta" href="/contact">Contact Us</a></section>
    </main>
  );
}
