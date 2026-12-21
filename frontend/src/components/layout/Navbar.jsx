export default function Navbar({ businessName, search, onSearch, onMenu, onLogout, signingOut, token, onLogin, onStoreClick, menuOpen }) {
  return (
    <header className="topbar">
      <button className="mobile-menu-button" aria-label="Open navigation menu" aria-expanded={menuOpen} onClick={onMenu}>☰</button>
      <button className="store" onClick={onStoreClick}><span>▣</span><span><b>{businessName || "BillMitra"}</b><small>Business workspace</small></span><b>⌄</b></button>
      <input aria-label="Search" value={search} onChange={(event) => onSearch(event.target.value)} placeholder="Search products, customers..." />
      {token
        ? <button className="logout-button" onClick={onLogout} disabled={signingOut}>{signingOut ? "Signing out…" : "Sign out"}</button>
        : <button className="login-button" onClick={onLogin}>Sign in</button>}
    </header>
  );
}
