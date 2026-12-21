export default function GSTReports({ onNavigate }) {
  return (
    <section className="panel">
      <div className="panel-title"><h2>▤ &nbsp;GST Reports</h2><button className="link-button" onClick={onNavigate}>View all →</button></div>
      <div className="report-links">
        <button onClick={onNavigate}>Sales report</button>
        <button onClick={onNavigate}>Purchase report</button>
        <button onClick={onNavigate}>GST summary</button>
        <button onClick={onNavigate}>GSTR-1</button>
      </div>
    </section>
  );
}
