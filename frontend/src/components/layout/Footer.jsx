import billMitraLogo from "../../assets/logo/billmitra-logo.png";

const pageLinks = [
  ["Home", "/"],
  ["Features", "/features"],
  ["Solutions", "/solutions"],
  ["Pricing", "/pricing"],
  ["About Us", "/about"],
  ["Contact", "/contact"],
];

export default function Footer() {
  return (
    <footer className="public-footer">
      <section className="footer-brand-column">
        <a className="public-footer-brand" href="/" aria-label="BillMitra home">
          <img src={billMitraLogo} alt="" />
          <span><b>BillMitra</b><small>by KOLTE GROUP</small></span>
        </a>
        <p>Smart Billing &amp; Accounting Solution for Your Business.</p>
      </section>

      <nav className="footer-links-column" aria-label="Footer navigation">
        <h2>Explore</h2>
        {pageLinks.map(([label, path]) => <a key={path} href={path}>{label}</a>)}
      </nav>

      <section className="footer-contact-column">
        <h2>Contact</h2>
        <p>Kolte Web Development Agency / KOLTE GROUP</p>
        <a href="mailto:kolte.webdevelopment24@gmail.com">kolte.webdevelopment24@gmail.com</a>
        <a href="tel:+919691889878">9691889878</a>
        <a href="https://www.koltegroup.in">www.koltegroup.in</a>
        <address>478, Vikas Nagar, Airport Road,<br />Indore, Madhya Pradesh, India, 452005</address>
      </section>

      <small className="public-copyright">© {new Date().getFullYear()} KOLTE GROUP · BillMitra</small>
    </footer>
  );
}
