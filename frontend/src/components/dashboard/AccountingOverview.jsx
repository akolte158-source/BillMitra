export default function AccountingOverview({ onView }) {
  return (
    <section className="panel">
      <div className="panel-title"><h2>▦ &nbsp;Accounting Overview</h2><span>Financial year</span></div>
      <button className="accounting-placeholder" onClick={onView}>View posted journal balances</button>
    </section>
  );
}
