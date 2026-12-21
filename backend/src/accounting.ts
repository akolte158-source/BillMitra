import { Hono } from "hono";
import type { Env } from "./index";
import type { Session } from "./security/session";

type AppBindings = { Bindings: Env; Variables: { session: Session } };
type TrialBalanceRow = {
  account_id: string;
  account_code: string;
  name: string;
  account_type: string;
  active: number;
  opening_balance_paise: number;
  debit_paise: number;
  credit_paise: number;
};

const api = new Hono<AppBindings>();

api.get("/accounting/trial-balance", async (c) => {
  const session = c.get("session");
  const result = await c.env.DB.prepare(
    "SELECT a.id AS account_id, a.account_code, a.name, a.account_type, a.active, " +
    "COALESCE(l.opening_balance_paise, 0) AS opening_balance_paise, " +
    "COALESCE(j.debit_paise, 0) AS debit_paise, COALESCE(j.credit_paise, 0) AS credit_paise " +
    "FROM accounts a " +
    "LEFT JOIN (" +
    "SELECT jl.account_id, SUM(jl.debit_paise) AS debit_paise, SUM(jl.credit_paise) AS credit_paise " +
    "FROM journal_lines jl JOIN journal_entries je ON je.id = jl.journal_entry_id " +
    "AND je.business_id = jl.business_id AND je.store_id = jl.store_id " +
    "WHERE jl.business_id = ? AND jl.store_id = ? GROUP BY jl.account_id" +
    ") j ON j.account_id = a.id " +
    "LEFT JOIN (" +
    "SELECT account_id, SUM(opening_balance_paise) AS opening_balance_paise FROM ledgers " +
    "WHERE business_id = ? AND (store_id = ? OR store_id IS NULL) GROUP BY account_id" +
    ") l ON l.account_id = a.id " +
    "WHERE a.business_id = ? ORDER BY a.account_code",
  ).bind(session.businessId, session.storeId, session.businessId, session.storeId, session.businessId)
    .all<TrialBalanceRow>();

  let debitTotalPaise = 0;
  let creditTotalPaise = 0;
  const records = (result.results ?? []).map((row) => {
    const openingBalancePaise = safePaise(row.opening_balance_paise, "opening balance");
    const debitPaise = safePaise(row.debit_paise, "debit total");
    const creditPaise = safePaise(row.credit_paise, "credit total");
    const netDebitPaise = safePaise(debitPaise - creditPaise, "net account balance");
    const debitBalancePaise = Math.max(netDebitPaise, 0);
    const creditBalancePaise = Math.max(-netDebitPaise, 0);
    debitTotalPaise = safePaise(debitTotalPaise + debitBalancePaise, "trial-balance debit total");
    creditTotalPaise = safePaise(creditTotalPaise + creditBalancePaise, "trial-balance credit total");

    return {
      accountId: row.account_id,
      accountCode: row.account_code,
      name: row.name,
      accountType: row.account_type,
      active: row.active === 1,
      openingBalancePaise,
      debitPaise,
      creditPaise,
      debitBalancePaise,
      creditBalancePaise,
    };
  });

  return c.json({
    records,
    totals: { debitBalancePaise: debitTotalPaise, creditBalancePaise: creditTotalPaise },
    balanced: debitTotalPaise === creditTotalPaise,
    basis: "journal_movements",
    openingBalancesIncluded: false,
  });
});

function safePaise(value: unknown, label: string) {
  const amount = Number(value ?? 0);
  if (!Number.isSafeInteger(amount)) throw new RangeError(`Accounting ${label} exceeds the safe integer range.`);
  return amount;
}

export default api;
