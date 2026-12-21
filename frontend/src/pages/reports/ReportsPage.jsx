export default function ReportsPage({ activeReport, reportRecords, onRunReport, onDownload, formatRupees }) {
  const reports = [
    ["Sales Report", "sales-report"],
    ["Purchase Report", "purchase-report"],
    ["GST Summary", "gst-summary"],
    ["GSTR-1", "gstr-1"],
    ["Stock Report", "stock-report"],
    ["Profit & Loss", "profit-loss"],
  ];

  return (
    <>
      <div className="heading">
        <div><h1>GST &amp; Reports</h1><p>Generate financial and tax reports</p></div>
        {activeReport && <button className="primary" onClick={onDownload}>Download CSV</button>}
      </div>
      <div className="module-grid">
        {reports.map(([label, report]) => <button className="module-card" key={report} onClick={() => onRunReport(report)}>
          <strong>{label}</strong><span>Generate report →</span>
        </button>)}
      </div>
      {activeReport && <section className="data-panel report-table">
        <h2>{activeReport.replace(/-/g, " ")}</h2>
        <table>
          <thead><tr>{reportRecords[0]
            ? Object.keys(reportRecords[0]).map((key) => <th key={key}>{key.replace(/_/g, " ")}</th>)
            : <th>Result</th>}</tr></thead>
          <tbody>{reportRecords.length
            ? reportRecords.map((row, index) => <tr key={String(row.id ?? index)}>
              {Object.entries(row).map(([key, value]) => <td key={key}>
                {key.endsWith("_paise") && typeof value === "number" ? formatRupees(value) : String(value ?? "—")}
              </td>)}
            </tr>)
            : <tr><td className="empty-table">No records available for this report.</td></tr>}
          </tbody>
        </table>
      </section>}
    </>
  );
}
