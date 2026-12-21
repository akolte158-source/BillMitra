export default function DashboardLayout({ sidebar, navbar, children }) {
  return (
    <div className="app-shell">
      {sidebar}
      <main className="main">
        {navbar}
        <section className="content">{children}</section>
      </main>
    </div>
  );
}
