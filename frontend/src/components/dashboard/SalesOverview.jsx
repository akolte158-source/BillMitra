export default function SalesOverview({ period }) {
  return (
    <section className="panel">
      <div className="panel-title"><h2>▥ &nbsp;Sales Overview</h2><span>{period}</span></div>
      <div className="empty-chart"><span>▥</span><b>Sales activity will appear here</b><small>Once sales are recorded in the system.</small></div>
    </section>
  );
}
