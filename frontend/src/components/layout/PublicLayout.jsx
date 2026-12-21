import { useEffect, useState } from "react";
import billMitraLogo from "../../assets/logo/billmitra-logo.png";
import Footer from "./Footer.jsx";

const links = [
  ["Home", "/"],
  ["Features", "/features"],
  ["Solutions", "/solutions"],
  ["Pricing", "/pricing"],
  ["About Us", "/about"],
  ["Contact", "/contact"],
];

export default function PublicLayout({ children, page, authenticated, onLogin, onDashboard }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const pageMetadata = {
    "/": ["BillMitra | Smart Billing & Accounting", "BillMitra helps businesses manage billing, inventory, GST, accounting, and business operations."],
    "/features": ["BillMitra Features | Billing, GST & Inventory", "Explore BillMitra features for billing, POS, inventory, accounting, GST, and business reports."],
    "/solutions": ["BillMitra Solutions for Businesses", "Explore how BillMitra's available business workflows can support retail, wholesale, and service businesses."],
    "/pricing": ["BillMitra Pricing", "Contact KOLTE GROUP for current BillMitra plan pricing and availability."],
    "/about": ["About BillMitra by KOLTE GROUP", "Learn about BillMitra, a smart billing and accounting solution by KOLTE GROUP."],
    "/contact": ["Contact BillMitra", "Contact Kolte Web Development Agency / KOLTE GROUP about BillMitra."],
    "/404": ["Page Not Found | BillMitra", "The requested BillMitra page could not be found."],
  };
  useEffect(() => {
    const [title, description] = pageMetadata[page] || pageMetadata["/"];
    document.title = title;
    let descriptionTag = document.querySelector('meta[name="description"]');
    if (!descriptionTag) {
      descriptionTag = document.createElement("meta");
      descriptionTag.name = "description";
      document.head.appendChild(descriptionTag);
    }
    descriptionTag.content = description;
    let canonical = document.querySelector('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.rel = "canonical";
      document.head.appendChild(canonical);
    }
    canonical.href = new URL(page, window.location.origin).href;
    document.querySelector('meta[property="og:title"]')?.setAttribute("content", title);
    document.querySelector('meta[property="og:description"]')?.setAttribute("content", description);
    document.querySelector('meta[property="og:url"]')?.setAttribute("content", canonical.href);
  }, [page]);

  return (
    <div className="public-home">
      <header className="public-header">
        <a className="public-brand" href="/" aria-label="BillMitra home" onClick={() => setMenuOpen(false)}>
          <img src={billMitraLogo} alt="" />
          <span><b>BillMitra</b><strong>by KOLTE GROUP</strong></span>
        </a>
        <nav className={`public-nav${menuOpen ? " is-open" : ""}`} aria-label="Main navigation">
          {links.map(([label, path]) => (
            <a key={path} className={page === path ? "active" : ""} href={path} onClick={() => setMenuOpen(false)}>
              {label}
            </a>
          ))}
        </nav>
        <div className="public-actions">
          <button className="public-login" onClick={onLogin}>Login</button>
          <button className="public-cta" onClick={authenticated ? onDashboard : onLogin}>Get Started <span aria-hidden="true">→</span></button>
          <button className="public-menu-button" aria-label="Toggle navigation" aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}>☰</button>
        </div>
      </header>
      {children}
      <Footer />
    </div>
  );
}
