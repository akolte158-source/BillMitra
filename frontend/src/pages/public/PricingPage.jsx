const plans = [
  ["Starter", "Basic dashboard, limited products, basic billing, and basic reports."],
  ["Basic", "Billing, inventory, customer management, GST invoice support, and standard reports."],
  ["Professional", "Advanced POS, accounting, GST reports, advanced inventory, and business analytics."],
  ["Enterprise", "Multiple stores, branches, permissions, centralized management, and priority support."],
];

export default function PricingPage() {
  return (
    <main className="public-inner">
      <section className="public-page-hero"><span className="public-eyebrow">BILLMITRA PLANS</span><h1>Plans for different business needs</h1><p>Prices and billing periods are not shown until configured by the administrator. Contact us for current plan amounts, availability, and terms.</p></section>
      <section className="public-pricing-grid">{plans.map(([name, description]) => <article className="public-plan" key={name}><h2>{name}</h2><p className="plan-price">Contact for current pricing</p><p>{description}</p><a className="public-cta" href="/contact">Ask about this plan</a></article>)}</section>
      <section className="public-pricing"><h2>Subscription details</h2><p>Plan prices, renewal terms, cancellation rules, and payment availability should be confirmed with KOLTE GROUP before subscribing. Razorpay subscription checkout is not offered here unless enabled and verified for your account.</p><h3>Frequently asked</h3><p><strong>Are these prices final?</strong> No prices are displayed until administrator-configured amounts are available.</p><p><strong>How do I choose a plan?</strong> Contact us to discuss current availability and business requirements.</p><a className="public-secondary" href="/contact">Ask about plans</a></section>
    </main>
  );
}
