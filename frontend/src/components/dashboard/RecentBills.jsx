export default function RecentBills({ invoices = [], formatRupees, onViewAll }) {
  return (
    <section className="panel">
      <div className="panel-title"><h2>◷ &nbsp;Recent Bills</h2><button className="link-button" onClick={onViewAll}>View all →</button></div>
      {invoices.length
        ? invoices.map((invoice) => <div className="invoice-row" key={invoice.id}><b>{invoice.invoiceNumber}</b><span>{formatRupees(invoice.totalPaise)}</span><small>{invoice.status}</small></div>)
        : <div className="empty-list">No invoices to display yet.</div>}
    </section>
  );
}
