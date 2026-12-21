export default function NotFound({ onHome, onLogin }) {
  return (
    <main className="public-inner">
      <section className="public-page-hero">
        <span className="public-eyebrow">404 · PAGE NOT FOUND</span>
        <h1>This page isn’t available</h1>
        <p>The address may be incorrect, or the page may have moved.</p>
        <div className="public-hero-actions">
          <button className="public-cta" onClick={onHome}>Back to BillMitra</button>
          <button className="public-secondary" onClick={onLogin}>Sign in</button>
        </div>
      </section>
    </main>
  );
}
