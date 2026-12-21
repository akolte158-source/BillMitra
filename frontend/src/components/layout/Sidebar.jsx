import billMitraLogo from "../../assets/logo/billmitra-logo.png";

export default function Sidebar({ activePage, open, onNavigate, onClose, items = [] }) {
  const defaultItems = [
    ["⌂", "Dashboard"], ["▤", "Sales"], ["▣", "Purchase"], ["◇", "Inventory"],
    ["▧", "GST & Reports"], ["▦", "Accounts"], ["▣", "POS (Billing)"],
    ["♙", "Customers"], ["♧", "Suppliers"], ["⚙", "Settings"],
  ];
  const navigationItems = items.length ? items : defaultItems;

  return (
    <aside className={`sidebar${open ? " is-open" : ""}`}>
      <button className="brand" onClick={() => onNavigate("Dashboard")}>
        <img className="brand-logo" src={billMitraLogo} alt="" />
        <span><b>BillMitra</b><small>by KOLTE GROUP</small></span>
      </button>
      <nav>
        {navigationItems.map(([icon, label]) => (
          <button key={label} className={activePage === label ? "active" : ""} onClick={() => { onNavigate(label); onClose?.(); }}>
            <span>{icon}</span>{label}
          </button>
        ))}
      </nav>
      <div className="premium"><strong>✦</strong><b>Business Management</b><small>BillMitra</small></div>
    </aside>
  );
}
