import { useEffect, useState } from "react";
import { fetchTrialBalance } from "../../services/accounting.service.js";

export default function TrialBalancePage({ formatRupees, onBack }) {
  const [report, setReport] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    fetchTrialBalance()
      .then((result) => {
        if (active) setReport(result);
      })
      .catch((cause) => {
        if (active) setError(cause instanceof Error ? cause.message : "Could not load the trial balance.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [reloadKey]);

  return (
    <>
      <div className="heading">
        <div><h1>Trial Balance</h1><p>Balances calculated from posted journal movements for this store.</p></div>
        <div className="modal-actions">
          <button type="button" onClick={onBack}>Accounts</button>
          <button type="button" disabled={loading} onClick={() => setReloadKey((key) => key + 1)}>
            {loading ? "Loading…" : "Refresh"}
          </button>
        </div>
      </div>
      <div className="notice" role="note">
        Opening balances are shown separately and excluded from these totals because their debit/credit sign convention is not defined.
      </div>
      {error && <div className="form-error" role="alert">{error}</div>}
      {report && (
        <>
          <div className="module-grid">
            <section className="data-panel">
              <span>Total debit balance</span>
              <h2>{formatRupees(report.totals.debitBalancePaise)}</h2>
            </section>
            <section className="data-panel">
              <span>Total credit balance</span>
              <h2>{formatRupees(report.totals.creditBalancePaise)}</h2>
            </section>
            <section className="data-panel">
              <span>Journal movement check</span>
              <h2>{report.balanced ? "Balanced" : "Out of balance"}</h2>
            </section>
          </div>
          <section className="data-panel responsive-table">
            <table>
              <thead>
                <tr>
                  <th>Code</th><th>Account</th><th>Type</th><th>Opening balance (unclassified)</th>
                  <th>Journal debits</th><th>Journal credits</th><th>Debit balance</th><th>Credit balance</th>
                </tr>
              </thead>
              <tbody>
                {report.records.length ? report.records.map((record) => (
                  <tr key={record.accountId}>
                    <td>{record.accountCode}</td><td>{record.name}</td><td>{record.accountType}</td>
                    <td>{formatRupees(record.openingBalancePaise)}</td>
                    <td>{formatRupees(record.debitPaise)}</td><td>{formatRupees(record.creditPaise)}</td>
                    <td>{formatRupees(record.debitBalancePaise)}</td><td>{formatRupees(record.creditBalancePaise)}</td>
                  </tr>
                )) : <tr><td colSpan={8} className="empty-table">{loading ? "Loading accounts…" : "No account records found."}</td></tr>}
              </tbody>
              <tfoot>
                <tr>
                  <th colSpan={6}>Totals</th>
                  <th>{formatRupees(report.totals.debitBalancePaise)}</th>
                  <th>{formatRupees(report.totals.creditBalancePaise)}</th>
                </tr>
              </tfoot>
            </table>
          </section>
        </>
      )}
      {!report && loading && <section className="data-panel" aria-live="polite">Loading trial balance…</section>}
      {!report && error && <button type="button" onClick={() => setReloadKey((key) => key + 1)}>Try again</button>}
    </>
  );
}
