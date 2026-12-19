import { Hono, type Context } from "hono";
import { hashPassword, type Session } from "./security/session";
import type { Env } from "./index";

type AppBindings = { Bindings: Env; Variables: { session: Session } };
type ApiContext = Context<AppBindings>;
type TransactionType = "sales" | "purchases";
type Contact = { id: string; name: string; phone: string | null; address: string | null };
type TransactionLine = {
  productId: string;
  productName: string;
  sku: string | null;
  unit: string;
  quantity: number;
  unitPricePaise: number;
  discountPaise: number;
  gstRate: number;
  totalPaise: number;
};
type TransactionInput = {
  contact: Contact;
  invoiceNumber: string;
  date: number;
  billingAddress: string | null;
  deliveryAddress: string | null;
  paymentMethod: string | null;
  deliveryStatus: string;
  notes: string | null;
  paidPaise: number;
  totalPaise: number;
  subtotalPaise: number;
  gstPaise: number;
  lines: TransactionLine[];
};

const api = new Hono<AppBindings>();
const paymentMethods = ["cash", "upi", "card", "net-banking", "other"];
const deliveryStatuses = ["pending", "packed", "shipped", "delivered", "cancelled"];

api.get("/transactions/:kind", async (c) => {
  const session = c.get("session");
  const kind = c.req.param("kind");
  if (kind === "sales") {
    const result = await c.env.DB.prepare(
      "SELECT s.id, s.sale_number AS invoice_number, s.transaction_date, s.customer_id, c.name AS contact_name, " +
      "c.phone AS contact_phone, s.total_paise, s.paid_paise, MAX(s.paid_paise, s.total_paise - COALESCE(i.balance_paise, s.total_paise)) AS paid_total_paise, " +
      "MAX(0, s.total_paise - MAX(s.paid_paise, s.total_paise - COALESCE(i.balance_paise, s.total_paise))) AS balance_paise, " +
      "s.payment_status, s.delivery_status, s.status, i.id AS invoice_id " +
      "FROM sales s LEFT JOIN customers c ON c.id = s.customer_id AND c.business_id = s.business_id AND c.store_id = s.store_id " +
      "LEFT JOIN invoices i ON i.sale_id = s.id AND i.business_id = s.business_id AND i.store_id = s.store_id " +
      "WHERE s.business_id = ? AND s.store_id = ? ORDER BY s.transaction_date DESC LIMIT 500",
    ).bind(session.businessId, session.storeId).all<Record<string, unknown>>();
    return c.json({ records: result.results ?? [] });
  }
  if (kind === "purchases") {
    const result = await c.env.DB.prepare(
      "SELECT p.id, p.purchase_number AS invoice_number, p.transaction_date, p.supplier_id, " +
      "COALESCE(p.supplier_name, s.name) AS contact_name, COALESCE(p.supplier_phone, s.phone) AS contact_phone, " +
      "p.total_paise, p.paid_paise, p.payment_status, MAX(0, p.total_paise - p.paid_paise) AS balance_paise, " +
      "p.status, i.id AS invoice_id FROM purchases p " +
      "LEFT JOIN suppliers s ON s.id = p.supplier_id AND s.business_id = p.business_id AND s.store_id = p.store_id " +
      "LEFT JOIN invoices i ON i.purchase_id = p.id AND i.business_id = p.business_id AND i.store_id = p.store_id " +
      "WHERE p.business_id = ? AND p.store_id = ? ORDER BY p.transaction_date DESC LIMIT 500",
    ).bind(session.businessId, session.storeId).all<Record<string, unknown>>();
    return c.json({ records: result.results ?? [] });
  }
  if (kind === "invoices") {
    const result = await c.env.DB.prepare(
      "SELECT i.id, i.invoice_type, i.invoice_number, i.invoice_date, i.status, i.total_paise, " +
      "MAX(i.paid_paise, i.total_paise - i.balance_paise) AS paid_paise, i.balance_paise, i.sale_id, i.purchase_id, " +
      "COALESCE(c.name, p.supplier_name, s.name, '—') AS contact_name " +
      "FROM invoices i LEFT JOIN customers c ON c.id = i.customer_id AND c.business_id = i.business_id " +
      "LEFT JOIN suppliers s ON s.id = i.supplier_id AND s.business_id = i.business_id " +
      "LEFT JOIN purchases p ON p.id = i.purchase_id AND p.business_id = i.business_id AND p.store_id = i.store_id " +
      "WHERE i.business_id = ? AND i.store_id = ? ORDER BY i.invoice_date DESC LIMIT 500",
    ).bind(session.businessId, session.storeId).all<Record<string, unknown>>();
    return c.json({ records: result.results ?? [] });
  }
  if (kind === "payments") {
    const result = await c.env.DB.prepare(
      "SELECT tp.id, tp.amount_paise, tp.payment_method, tp.reference, tp.created_at, " +
      "COALESCE(s.sale_number, p.purchase_number) AS invoice_number, " +
      "CASE WHEN tp.sale_id IS NOT NULL THEN 'sales' ELSE 'purchases' END AS transaction_type " +
      "FROM transaction_payments tp LEFT JOIN sales s ON s.id = tp.sale_id AND s.business_id = tp.business_id AND s.store_id = tp.store_id " +
      "LEFT JOIN purchases p ON p.id = tp.purchase_id AND p.business_id = tp.business_id AND p.store_id = tp.store_id " +
      "WHERE tp.business_id = ? AND tp.store_id = ? ORDER BY tp.created_at DESC LIMIT 500",
    ).bind(session.businessId, session.storeId).all<Record<string, unknown>>();
    return c.json({ records: result.results ?? [] });
  }
  return c.json({ error: "Unknown transaction history." }, 404);
});

api.get("/transactions/invoices/:id", async (c) => {
  const session = c.get("session");
  const invoice = await c.env.DB.prepare(
    "SELECT i.*, b.name AS business_name, b.address AS business_address, b.phone AS business_phone, " +
    "b.email AS business_email, b.gstin AS business_gstin, b.logo_key, " +
    "c.name AS customer_name, c.phone AS customer_phone, c.email AS customer_email, c.address AS customer_address, " +
    "c.city AS customer_city, c.state AS customer_state, c.gstin AS customer_gstin, " +
    "COALESCE(p.supplier_name, sup.name) AS supplier_name, COALESCE(p.supplier_phone, sup.phone) AS supplier_phone, " +
    "COALESCE(p.supplier_address, sup.address) AS supplier_address " +
    "FROM invoices i JOIN businesses b ON b.id = i.business_id " +
    "LEFT JOIN customers c ON c.id = i.customer_id AND c.business_id = i.business_id " +
    "LEFT JOIN suppliers sup ON sup.id = i.supplier_id AND sup.business_id = i.business_id " +
    "LEFT JOIN purchases p ON p.id = i.purchase_id AND p.business_id = i.business_id AND p.store_id = i.store_id " +
    "WHERE i.id = ? AND i.business_id = ? AND i.store_id = ?",
  ).bind(c.req.param("id"), session.businessId, session.storeId).first<Record<string, unknown>>();
  if (!invoice) return c.json({ error: "Invoice is unavailable in this store." }, 404);

  const invoiceType = invoice.invoice_type === "purchases" ? "purchases" : "sales";
  let sourceId = String(invoiceType === "sales" ? invoice.sale_id ?? "" : invoice.purchase_id ?? "");
  if (!sourceId && invoiceType === "sales") {
    const legacy = await c.env.DB.prepare(
      "SELECT id FROM sales WHERE business_id = ? AND store_id = ? AND sale_number = ?",
    ).bind(session.businessId, session.storeId, String(invoice.invoice_number).replace(/^INV-/, "SAL-")).first<{ id: string }>();
    sourceId = legacy?.id ?? "";
  }
  const itemTable = invoiceType === "sales" ? "sale_items" : "purchase_items";
  const foreignKey = invoiceType === "sales" ? "sale_id" : "purchase_id";
  const items = sourceId
    ? await c.env.DB.prepare(
      `SELECT li.id, li.product_id, COALESCE(li.product_name, pr.name) AS product_name, ` +
      `COALESCE(li.sku, pr.sku) AS sku, COALESCE(li.unit, pr.unit, 'Piece') AS unit, ` +
      "li.quantity, li.unit_price_paise, li.discount_paise, li.gst_rate, li.total_paise " +
      `FROM ${itemTable} li LEFT JOIN products pr ON pr.id = li.product_id AND pr.business_id = li.business_id AND pr.store_id = li.store_id ` +
      `WHERE li.${foreignKey} = ? AND li.business_id = ? AND li.store_id = ? ORDER BY li.id`,
    ).bind(sourceId, session.businessId, session.storeId).all<Record<string, unknown>>()
    : { results: [] };
  const manualPayments = await c.env.DB.prepare(
    "SELECT id, amount_paise, payment_method, reference, created_at FROM transaction_payments " +
    "WHERE business_id = ? AND store_id = ? AND (sale_id = ? OR purchase_id = ?) ORDER BY created_at",
  ).bind(session.businessId, session.storeId,
    invoiceType === "sales" ? sourceId : "", invoiceType === "purchases" ? sourceId : "").all<Record<string, unknown>>();
  const gatewayPayments = await c.env.DB.prepare(
    "SELECT id, amount_paise, status, created_at FROM payments WHERE invoice_id = ? AND business_id = ? AND store_id = ? ORDER BY created_at",
  ).bind(invoice.id, session.businessId, session.storeId).all<Record<string, unknown>>();
  return c.json({
    invoice: {
      ...invoice,
      paid_paise: Math.max(Number(invoice.paid_paise ?? 0), Number(invoice.total_paise) - Number(invoice.balance_paise)),
    },
    items: items.results ?? [],
    payments: [...(manualPayments.results ?? []), ...(gatewayPayments.results ?? [])],
  });
});

api.get("/transactions/:kind/:id", async (c) => {
  const type = transactionType(c.req.param("kind"));
  if (!type) return c.json({ error: "Unknown transaction type." }, 404);
  const session = c.get("session");
  const table = type;
  const numberColumn = type === "sales" ? "sale_number" : "purchase_number";
  const header = await c.env.DB.prepare(
    `SELECT * FROM ${table} WHERE id = ? AND business_id = ? AND store_id = ?`,
  ).bind(c.req.param("id"), session.businessId, session.storeId).first<Record<string, unknown>>();
  if (!header) return c.json({ error: "Transaction is unavailable in this store." }, 404);
  const lineTable = type === "sales" ? "sale_items" : "purchase_items";
  const idColumn = type === "sales" ? "sale_id" : "purchase_id";
  const lines = await c.env.DB.prepare(
    `SELECT li.id, li.product_id, COALESCE(li.product_name, pr.name) AS product_name, COALESCE(li.sku, pr.sku) AS sku, ` +
    `COALESCE(li.unit, pr.unit, 'Piece') AS unit, li.quantity, li.unit_price_paise, li.discount_paise, li.gst_rate, li.total_paise ` +
    `FROM ${lineTable} li LEFT JOIN products pr ON pr.id = li.product_id AND pr.business_id = li.business_id AND pr.store_id = li.store_id ` +
    `WHERE li.${idColumn} = ? AND li.business_id = ? AND li.store_id = ? ORDER BY li.id`,
  ).bind(header.id, session.businessId, session.storeId).all<Record<string, unknown>>();
  const invoice = await c.env.DB.prepare(
    `SELECT id, invoice_number, status, balance_paise, paid_paise FROM invoices WHERE ${type === "sales" ? "sale_id" : "purchase_id"} = ? AND business_id = ? AND store_id = ?`,
  ).bind(header.id, session.businessId, session.storeId).first<Record<string, unknown>>();
  const payments = await c.env.DB.prepare(
    `SELECT id, amount_paise, payment_method, reference, created_at FROM transaction_payments WHERE ${type === "sales" ? "sale_id" : "purchase_id"} = ? AND business_id = ? AND store_id = ? ORDER BY created_at`,
  ).bind(header.id, session.businessId, session.storeId).all<Record<string, unknown>>();
  return c.json({ transaction: header, number: header[numberColumn], invoice, items: lines.results ?? [], payments: payments.results ?? [] });
});

api.post("/transactions/:kind", async (c) => {
  const type = transactionType(c.req.param("kind"));
  if (!type) return c.json({ error: "Unknown transaction type." }, 404);
  const session = c.get("session");
  if (!canWriteTransactions(session)) return c.json({ error: "Your role cannot create business transactions." }, 403);
  const idempotencyKey = c.req.header("Idempotency-Key")?.trim() ?? "";
  if (!/^[A-Za-z0-9._:-]{8,128}$/.test(idempotencyKey)) {
    return c.json({ error: "A valid Idempotency-Key header is required." }, 400);
  }
  const body = await c.req.json<Record<string, unknown>>();
  const existing = await c.env.DB.prepare(
    `SELECT id, ${type === "sales" ? "sale_number" : "purchase_number"} AS number, total_paise FROM ${type} ` +
    "WHERE business_id = ? AND store_id = ? AND idempotency_key = ?",
  ).bind(session.businessId, session.storeId, idempotencyKey).first<Record<string, unknown>>();
  if (existing) return c.json({ ...existing, duplicate: true });

  const parsed = await parseTransaction(c, type, body);
  if (!parsed.ok) return c.json({ error: parsed.error }, parsed.status);
  const { values } = parsed;
  const id = crypto.randomUUID();
  const now = Date.now();
  const invoiceNumber = values.invoiceNumber || await allocateInvoiceNumber(
    c, type === "sales" ? "INV" : "PUR", values.date,
  );
  const duplicateNumber = await c.env.DB.prepare(
    "SELECT id FROM invoices WHERE business_id = ? AND store_id = ? AND invoice_number = ? LIMIT 1",
  ).bind(session.businessId, session.storeId, invoiceNumber).first();
  if (duplicateNumber) return c.json({ error: "That invoice number is already in use." }, 409);

  const invoiceId = crypto.randomUUID();
  const paymentStatus = getPaymentStatus(values.paidPaise, values.totalPaise);
  const warehouse = await ensureWarehouse(c, session);
  const accounting = await ensureTransactionAccounts(c, session);
  const initialPaymentId = values.paidPaise > 0 ? crypto.randomUUID() : null;
  const statements = [
    ...(warehouse.insert ? [warehouse.insert] : []),
    type === "sales"
      ? c.env.DB.prepare(
        "INSERT INTO sales (id, business_id, store_id, customer_id, sale_number, total_paise, status, created_at, transaction_date, paid_paise, payment_status, payment_method, billing_address, delivery_address, delivery_status, notes, idempotency_key) " +
        "VALUES (?, ?, ?, ?, ?, ?, 'posted', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      ).bind(id, session.businessId, session.storeId, values.contact.id, invoiceNumber, values.totalPaise,
        now, values.date, values.paidPaise, paymentStatus, values.paymentMethod, values.billingAddress,
        values.deliveryAddress, values.deliveryStatus, values.notes, idempotencyKey)
      : c.env.DB.prepare(
        "INSERT INTO purchases (id, business_id, store_id, supplier_id, purchase_number, total_paise, status, created_at, transaction_date, paid_paise, payment_status, payment_method, supplier_name, supplier_phone, supplier_address, notes, idempotency_key) " +
        "VALUES (?, ?, ?, ?, ?, ?, 'posted', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      ).bind(id, session.businessId, session.storeId, values.contact.id, invoiceNumber, values.totalPaise,
        now, values.date, values.paidPaise, paymentStatus, values.paymentMethod, values.contact.name,
        values.contact.phone, values.billingAddress, values.notes, idempotencyKey),
    ...values.lines.map((line) => insertLine(c, type, id, session, line)),
    ...values.lines.map((line) => insertStockMovement(c, session, warehouse.id, id, type, line.productId,
      type === "sales" ? -line.quantity : line.quantity, "posted", now, invoiceNumber)),
    c.env.DB.prepare(
      "INSERT INTO invoices (id, business_id, store_id, customer_id, invoice_number, status, total_paise, balance_paise, created_at, updated_at, invoice_type, sale_id, purchase_id, supplier_id, invoice_date, paid_paise, billing_address, delivery_address, payment_method, notes) " +
      "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    ).bind(invoiceId, session.businessId, session.storeId,
      type === "sales" ? values.contact.id : null, invoiceNumber, paymentStatus, values.totalPaise,
      values.totalPaise - values.paidPaise, now, now, type,
      type === "sales" ? id : null, type === "purchases" ? id : null,
      type === "purchases" ? values.contact.id : null, values.date, values.paidPaise,
      values.billingAddress, values.deliveryAddress, values.paymentMethod, values.notes),
    ...(initialPaymentId ? [insertTransactionPayment(c, session, initialPaymentId, type, id, values.paidPaise,
      values.paymentMethod ?? "cash", `${idempotencyKey}:initial`, now)] : []),
    ...insertTransactionJournal(c, session, accounting, type, id, values, now),
    ...(initialPaymentId ? insertPaymentJournal(
      c, session, accounting, type, initialPaymentId, values.paidPaise,
      values.paymentMethod ?? "cash", now,
    ) : []),
    auditStatement(c, session, "create", type === "sales" ? "sale" : "purchase", id,
      { invoiceNumber, totalPaise: values.totalPaise }),
  ];
  try {
    await c.env.DB.batch(statements);
  } catch (cause) {
    if (isInsufficientStock(cause)) return c.json({ error: "Transaction would make available stock negative." }, 409);
    if (isUniqueConflict(cause)) return c.json({ error: "Invoice number or idempotency key is already in use." }, 409);
    throw cause;
  }
  return c.json({
    id, invoiceId, invoiceNumber, totalPaise: values.totalPaise,
    paidPaise: values.paidPaise, balancePaise: values.totalPaise - values.paidPaise,
    paymentStatus,
  }, 201);
});

api.put("/transactions/:kind/:id", async (c) => {
  const type = transactionType(c.req.param("kind"));
  if (!type) return c.json({ error: "Unknown transaction type." }, 404);
  const session = c.get("session");
  if (!canWriteTransactions(session)) return c.json({ error: "Your role cannot edit business transactions." }, 403);
  const body = await c.req.json<Record<string, unknown>>();
  return updateTransaction(c, type, c.req.param("id"), body);
});

api.delete("/transactions/:kind/:id", async (c) => {
  const type = transactionType(c.req.param("kind"));
  if (!type) return c.json({ error: "Unknown transaction type." }, 404);
  return voidTransaction(c, type, c.req.param("id"));
});

api.put("/transactions/invoices/:id", async (c) => {
  const session = c.get("session");
  if (!canWriteTransactions(session)) return c.json({ error: "Your role cannot edit business transactions." }, 403);
  const invoice = await c.env.DB.prepare(
    "SELECT invoice_type, sale_id, purchase_id FROM invoices WHERE id = ? AND business_id = ? AND store_id = ?",
  ).bind(c.req.param("id"), session.businessId, session.storeId).first<{ invoice_type: string; sale_id: string | null; purchase_id: string | null }>();
  const type = invoice?.invoice_type === "purchases" ? "purchases" : "sales";
  const transactionId = type === "sales" ? invoice?.sale_id : invoice?.purchase_id;
  if (!invoice || !transactionId) return c.json({ error: "This invoice cannot be edited." }, 404);
  const body = await c.req.json<Record<string, unknown>>();
  return updateTransaction(c, type, transactionId, body);
});

api.delete("/transactions/invoices/:id", async (c) => {
  const session = c.get("session");
  if (!canDeleteTransactions(session)) return c.json({ error: "Only an owner or administrator can delete a bill." }, 403);
  const invoice = await c.env.DB.prepare(
    "SELECT invoice_type, sale_id, purchase_id FROM invoices WHERE id = ? AND business_id = ? AND store_id = ?",
  ).bind(c.req.param("id"), session.businessId, session.storeId).first<{ invoice_type: string; sale_id: string | null; purchase_id: string | null }>();
  const type = invoice?.invoice_type === "purchases" ? "purchases" : "sales";
  const transactionId = type === "sales" ? invoice?.sale_id : invoice?.purchase_id;
  if (!invoice || !transactionId) return c.json({ error: "This bill cannot be deleted." }, 404);
  return voidTransaction(c, type, transactionId);
});

api.post("/transactions/:kind/:id/payments", async (c) => {
  const type = transactionType(c.req.param("kind"));
  if (!type) return c.json({ error: "Unknown transaction type." }, 404);
  const session = c.get("session");
  if (!canWriteTransactions(session)) return c.json({ error: "Your role cannot record transaction payments." }, 403);
  const id = c.req.param("id");
  const body = await c.req.json<Record<string, unknown>>();
  const amountPaise = parseAmountPaise(body.amountPaise ?? body.amount, body.amountPaise === undefined);
  const paymentMethod = typeof body.paymentMethod === "string" ? body.paymentMethod.trim().toLowerCase() : "";
  const reference = typeof body.reference === "string" ? body.reference.trim().slice(0, 120) || null : null;
  const idempotencyKey = c.req.header("Idempotency-Key")?.trim() ?? "";
  if (amountPaise === null || amountPaise <= 0 || !paymentMethods.includes(paymentMethod) ||
      !/^[A-Za-z0-9._:-]{8,128}$/.test(idempotencyKey)) {
    return c.json({ error: "Enter a positive payment, a valid method, and an Idempotency-Key." }, 400);
  }
  const prior = await c.env.DB.prepare(
    "SELECT id, amount_paise FROM transaction_payments WHERE business_id = ? AND store_id = ? AND idempotency_key = ?",
  ).bind(session.businessId, session.storeId, idempotencyKey).first<{ id: string; amount_paise: number }>();
  if (prior) {
    if (Number(prior.amount_paise) !== amountPaise) {
      return c.json({ error: "This Idempotency-Key was already used for a different payment amount." }, 409);
    }
    return c.json({ id: prior.id, duplicate: true, amountPaise: prior.amount_paise });
  }
  const invoice = await c.env.DB.prepare(
    `SELECT id, balance_paise FROM invoices WHERE ${type === "sales" ? "sale_id" : "purchase_id"} = ? ` +
    "AND business_id = ? AND store_id = ? AND status != 'void'",
  ).bind(id, session.businessId, session.storeId).first<{ id: string; balance_paise: number }>();
  if (!invoice) return c.json({ error: "Open invoice was not found." }, 404);
  if (amountPaise > invoice.balance_paise) return c.json({ error: "Payment exceeds the outstanding balance." }, 409);

  const paymentId = crypto.randomUUID();
  const now = Date.now();
  const accounting = await ensureTransactionAccounts(c, session);
  const paymentInsert = c.env.DB.prepare(
    "INSERT INTO transaction_payments (id, business_id, store_id, sale_id, purchase_id, amount_paise, payment_method, reference, idempotency_key, created_by, created_at) " +
    "SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM invoices WHERE id = ? AND balance_paise >= ? AND status != 'void') " +
    "ON CONFLICT (business_id, store_id, idempotency_key) DO NOTHING",
  ).bind(paymentId, session.businessId, session.storeId, type === "sales" ? id : null,
    type === "purchases" ? id : null, amountPaise, paymentMethod, reference, idempotencyKey, session.sub, now,
    invoice.id, amountPaise);
  const invoiceUpdate = c.env.DB.prepare(
    "UPDATE invoices SET paid_paise = MIN(total_paise, paid_paise + ?), balance_paise = balance_paise - ?, " +
    "status = CASE WHEN balance_paise - ? = 0 THEN 'paid' ELSE 'partial' END, payment_method = ?, updated_at = ? " +
    "WHERE id = ? AND balance_paise >= ? AND EXISTS (SELECT 1 FROM transaction_payments WHERE id = ?)",
  ).bind(amountPaise, amountPaise, amountPaise, paymentMethod, now, invoice.id, amountPaise, paymentId);
  const recordUpdate = type === "sales"
    ? c.env.DB.prepare(
      "UPDATE sales SET paid_paise = (SELECT paid_paise FROM invoices WHERE id = ?), " +
      "payment_status = (SELECT status FROM invoices WHERE id = ?), payment_method = ? " +
      "WHERE id = ? AND business_id = ? AND store_id = ? AND changes() = 1",
    ).bind(invoice.id, invoice.id, paymentMethod, id, session.businessId, session.storeId)
    : c.env.DB.prepare(
      "UPDATE purchases SET paid_paise = (SELECT paid_paise FROM invoices WHERE id = ?), " +
      "payment_status = (SELECT status FROM invoices WHERE id = ?), payment_method = ? " +
      "WHERE id = ? AND business_id = ? AND store_id = ? AND changes() = 1",
    ).bind(invoice.id, invoice.id, paymentMethod, id, session.businessId, session.storeId);
  const statements = [
    paymentInsert,
    invoiceUpdate,
    recordUpdate,
    ...insertPaymentJournal(c, session, accounting, type, paymentId, amountPaise, paymentMethod, now),
    auditStatement(c, session, "payment", type === "sales" ? "sale" : "purchase", id,
      { amountPaise, paymentMethod, reference }),
  ];
  const results = await c.env.DB.batch(statements);
  if ((results[0]?.meta.changes ?? 0) !== 1) return c.json({ error: "Payment was already recorded or the balance changed. Refresh and retry." }, 409);
  return c.json({ id: paymentId, recorded: true }, 201);
});

api.get("/contacts/:kind", async (c) => {
  const session = c.get("session");
  const kind = c.req.param("kind");
  if (kind !== "customers" && kind !== "suppliers") return c.json({ error: "Unknown contact type." }, 404);
  const query = kind === "customers"
    ? "SELECT c.*, COALESCE(s.total_sales, 0) AS total_sales_paise, COALESCE(s.pending, 0) AS pending_balance_paise, 0 AS total_purchases_paise " +
      "FROM customers c LEFT JOIN (SELECT customer_id, business_id, store_id, SUM(total_paise) AS total_sales, SUM(MAX(0, total_paise - paid_paise)) AS pending FROM sales WHERE status != 'void' GROUP BY customer_id, business_id, store_id) s " +
      "ON s.customer_id = c.id AND s.business_id = c.business_id AND s.store_id = c.store_id " +
      "WHERE c.business_id = ? AND c.store_id = ? AND c.active = 1 ORDER BY c.name LIMIT 500"
    : "SELECT s.*, COALESCE(p.total_purchases, 0) AS total_purchases_paise, COALESCE(p.pending, 0) AS pending_balance_paise " +
      "FROM suppliers s LEFT JOIN (SELECT supplier_id, business_id, store_id, SUM(total_paise) AS total_purchases, SUM(MAX(0, total_paise - paid_paise)) AS pending FROM purchases WHERE status != 'void' GROUP BY supplier_id, business_id, store_id) p " +
      "ON p.supplier_id = s.id AND p.business_id = s.business_id AND p.store_id = s.store_id " +
      "WHERE s.business_id = ? AND s.store_id = ? AND s.active = 1 ORDER BY s.name LIMIT 500";
  const result = await c.env.DB.prepare(query).bind(session.businessId, session.storeId).all<Record<string, unknown>>();
  return c.json({ records: result.results ?? [] });
});

api.get("/contacts/:kind/:id/history", async (c) => {
  const session = c.get("session");
  const kind = c.req.param("kind");
  const id = c.req.param("id");
  if (kind === "customers") {
    const contact = await c.env.DB.prepare(
      "SELECT id, name FROM customers WHERE id = ? AND business_id = ? AND store_id = ?",
    ).bind(id, session.businessId, session.storeId).first();
    if (!contact) return c.json({ error: "Customer is unavailable in this store." }, 404);
    const result = await c.env.DB.prepare(
      "SELECT i.id, i.invoice_number, i.invoice_type, i.invoice_date, i.status, i.total_paise, " +
      "MAX(i.paid_paise, i.total_paise - i.balance_paise) AS paid_paise, i.balance_paise " +
      "FROM invoices i WHERE i.customer_id = ? AND i.business_id = ? AND i.store_id = ? ORDER BY i.invoice_date DESC LIMIT 500",
    ).bind(id, session.businessId, session.storeId).all<Record<string, unknown>>();
    return c.json({ records: result.results ?? [] });
  }
  if (kind === "suppliers") {
    const contact = await c.env.DB.prepare(
      "SELECT id, name FROM suppliers WHERE id = ? AND business_id = ? AND store_id = ?",
    ).bind(id, session.businessId, session.storeId).first();
    if (!contact) return c.json({ error: "Supplier is unavailable in this store." }, 404);
    const result = await c.env.DB.prepare(
      "SELECT i.id, i.invoice_number, i.invoice_type, i.invoice_date, i.status, i.total_paise, i.paid_paise, i.balance_paise " +
      "FROM invoices i WHERE i.supplier_id = ? AND i.business_id = ? AND i.store_id = ? ORDER BY i.invoice_date DESC LIMIT 500",
    ).bind(id, session.businessId, session.storeId).all<Record<string, unknown>>();
    return c.json({ records: result.results ?? [] });
  }
  return c.json({ error: "Unknown contact type." }, 404);
});

api.post("/contacts/:kind", async (c) => {
  const session = c.get("session");
  if (!canWriteTransactions(session)) return c.json({ error: "Your role cannot create business contacts." }, 403);
  const kind = c.req.param("kind");
  if (kind !== "customers" && kind !== "suppliers") return c.json({ error: "Unknown contact type." }, 404);
  const body = await c.req.json<Record<string, unknown>>();
  const values = parseContact(body);
  if (!values.ok) return c.json({ error: values.error }, 400);
  const id = crypto.randomUUID();
  const now = Date.now();
  await c.env.DB.prepare(
    `INSERT INTO ${kind} (id, business_id, store_id, name, phone, email, gstin, address, city, state, created_at, updated_at) ` +
    "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
  ).bind(id, session.businessId, session.storeId, values.name, values.phone, values.email, values.gstin,
    values.address, values.city, values.state, now, now).run();
  await c.env.DB.prepare(
    "INSERT INTO audit_logs (id, business_id, store_id, user_id, action, entity_type, entity_id, metadata, created_at) VALUES (?, ?, ?, ?, 'create', ?, ?, ?, ?)",
  ).bind(crypto.randomUUID(), session.businessId, session.storeId, session.sub, kind, id,
    JSON.stringify({ name: values.name }), now).run();
  return c.json({ id }, 201);
});

api.put("/contacts/:kind/:id", async (c) => {
  const session = c.get("session");
  if (!canWriteTransactions(session)) return c.json({ error: "Your role cannot edit business contacts." }, 403);
  const kind = c.req.param("kind");
  if (kind !== "customers" && kind !== "suppliers") return c.json({ error: "Unknown contact type." }, 404);
  const id = c.req.param("id");
  const body = await c.req.json<Record<string, unknown>>();
  const values = parseContact(body);
  if (!values.ok) return c.json({ error: values.error }, 400);
  const result = await c.env.DB.prepare(
    `UPDATE ${kind} SET name = ?, phone = ?, email = ?, gstin = ?, address = ?, city = ?, state = ?, updated_at = ? ` +
    "WHERE id = ? AND business_id = ? AND store_id = ? AND active = 1",
  ).bind(values.name, values.phone, values.email, values.gstin, values.address, values.city, values.state,
    Date.now(), id, session.businessId, session.storeId).run();
  if (result.meta.changes !== 1) return c.json({ error: "Contact is unavailable or inactive." }, 404);
  await c.env.DB.prepare(
    "INSERT INTO audit_logs (id, business_id, store_id, user_id, action, entity_type, entity_id, created_at) VALUES (?, ?, ?, ?, 'update', ?, ?, ?)",
  ).bind(crypto.randomUUID(), session.businessId, session.storeId, session.sub, kind, id, Date.now()).run();
  return c.json({ updated: true });
});

api.delete("/contacts/:kind/:id", async (c) => {
  const session = c.get("session");
  if (!canDeleteTransactions(session)) return c.json({ error: "Only an owner or administrator can remove contacts." }, 403);
  const kind = c.req.param("kind");
  if (kind !== "customers" && kind !== "suppliers") return c.json({ error: "Unknown contact type." }, 404);
  const id = c.req.param("id");
  const now = Date.now();
  const result = await c.env.DB.prepare(
    `UPDATE ${kind} SET active = 0, updated_at = ? WHERE id = ? AND business_id = ? AND store_id = ? AND active = 1`,
  ).bind(now, id, session.businessId, session.storeId).run();
  if (result.meta.changes !== 1) return c.json({ error: "Contact is unavailable or already inactive." }, 404);
  await c.env.DB.prepare(
    "INSERT INTO audit_logs (id, business_id, store_id, user_id, action, entity_type, entity_id, created_at) VALUES (?, ?, ?, ?, 'deactivate', ?, ?, ?)",
  ).bind(crypto.randomUUID(), session.businessId, session.storeId, session.sub, kind, id, now).run();
  return c.json({ deleted: true });
});

api.get("/users", async (c) => {
  const session = c.get("session");
  if (!canManageUsers(session)) return c.json({ error: "Your role cannot view user management." }, 403);
  const result = await c.env.DB.prepare(
    "SELECT id, name, email, phone, role, active, created_at, updated_at FROM users " +
    "WHERE business_id = ? AND store_id = ? ORDER BY created_at DESC LIMIT 500",
  ).bind(session.businessId, session.storeId).all<Record<string, unknown>>();
  return c.json({ records: result.results ?? [] });
});

api.post("/users", async (c) => {
  const session = c.get("session");
  if (!canManageUsers(session)) return c.json({ error: "Only an owner or administrator can create users." }, 403);
  const body = await c.req.json<Record<string, unknown>>();
  const user = parseUser(body, true);
  if (!user.ok) return c.json({ error: user.error }, 400);
  if (user.role === "admin" && session.role !== "owner") return c.json({ error: "Only the owner can assign the administrator role." }, 403);
  const id = crypto.randomUUID();
  const now = Date.now();
  const passwordHash = await hashPassword(user.password ?? "");
  try {
    await c.env.DB.prepare(
      "INSERT INTO users (id, business_id, store_id, name, email, phone, password_hash, role, active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)",
    ).bind(id, session.businessId, session.storeId, user.name, user.email, user.phone, passwordHash, user.role, now, now).run();
  } catch (cause) {
    if (isUniqueConflict(cause)) return c.json({ error: "A user with this email already exists." }, 409);
    throw cause;
  }
  await c.env.DB.prepare(
    "INSERT INTO audit_logs (id, business_id, store_id, user_id, action, entity_type, entity_id, metadata, created_at) VALUES (?, ?, ?, ?, 'create', 'user', ?, ?, ?)",
  ).bind(crypto.randomUUID(), session.businessId, session.storeId, session.sub, id,
    JSON.stringify({ role: user.role }), now).run();
  return c.json({ id }, 201);
});

api.put("/users/:id", async (c) => {
  const session = c.get("session");
  if (!canManageUsers(session)) return c.json({ error: "Only an owner or administrator can edit users." }, 403);
  const id = c.req.param("id");
  const body = await c.req.json<Record<string, unknown>>();
  const user = parseUser(body, false);
  if (!user.ok) return c.json({ error: user.error }, 400);
  const current = await c.env.DB.prepare(
    "SELECT id, role, active FROM users WHERE id = ? AND business_id = ? AND store_id = ?",
  ).bind(id, session.businessId, session.storeId).first<{ id: string; role: string; active: number }>();
  if (!current) return c.json({ error: "User is unavailable in this business." }, 404);
  if (current.role === "owner") return c.json({ error: "The business owner account cannot be edited here." }, 403);
  if (user.role === "admin" && session.role !== "owner") return c.json({ error: "Only the owner can assign the administrator role." }, 403);
  if (id === session.sub && !user.active) return c.json({ error: "You cannot deactivate your own account." }, 400);
  const passwordHash = user.password ? await hashPassword(user.password) : null;
  const now = Date.now();
  const statements = [
    c.env.DB.prepare(
      "UPDATE users SET name = ?, email = ?, phone = ?, role = ?, active = ?, password_hash = COALESCE(?, password_hash), updated_at = ? " +
      "WHERE id = ? AND business_id = ? AND store_id = ?",
    ).bind(user.name, user.email, user.phone, user.role, user.active ? 1 : 0, passwordHash, now,
      id, session.businessId, session.storeId),
    ...(user.active && user.role === current.role && !passwordHash ? [] : [
      c.env.DB.prepare("UPDATE auth_sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL").bind(now, id),
    ]),
    c.env.DB.prepare(
      "INSERT INTO audit_logs (id, business_id, store_id, user_id, action, entity_type, entity_id, metadata, created_at) VALUES (?, ?, ?, ?, 'update', 'user', ?, ?, ?)",
    ).bind(crypto.randomUUID(), session.businessId, session.storeId, session.sub, id,
      JSON.stringify({ role: user.role, active: user.active }), now),
  ];
  try {
    const results = await c.env.DB.batch(statements);
    if ((results[0]?.meta.changes ?? 0) !== 1) return c.json({ error: "User is unavailable in this business." }, 404);
  } catch (cause) {
    if (isUniqueConflict(cause)) return c.json({ error: "A user with this email already exists." }, 409);
    throw cause;
  }
  return c.json({ updated: true });
});

api.delete("/users/:id", async (c) => {
  const session = c.get("session");
  if (!canDeleteTransactions(session)) return c.json({ error: "Only an owner or administrator can remove users." }, 403);
  const id = c.req.param("id");
  if (id === session.sub) return c.json({ error: "You cannot deactivate your own account." }, 400);
  const current = await c.env.DB.prepare(
    "SELECT role FROM users WHERE id = ? AND business_id = ? AND store_id = ? AND active = 1",
  ).bind(id, session.businessId, session.storeId).first<{ role: string }>();
  if (!current) return c.json({ error: "User is unavailable or already inactive." }, 404);
  if (current.role === "owner") return c.json({ error: "The business owner cannot be removed." }, 403);
  const now = Date.now();
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE users SET active = 0, updated_at = ? WHERE id = ? AND business_id = ? AND store_id = ?")
      .bind(now, id, session.businessId, session.storeId),
    c.env.DB.prepare("UPDATE auth_sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL").bind(now, id),
    c.env.DB.prepare(
      "INSERT INTO audit_logs (id, business_id, store_id, user_id, action, entity_type, entity_id, created_at) VALUES (?, ?, ?, ?, 'deactivate', 'user', ?, ?)",
    ).bind(crypto.randomUUID(), session.businessId, session.storeId, session.sub, id, now),
  ]);
  return c.json({ deleted: true });
});

api.get("/business/profile", async (c) => {
  const session = c.get("session");
  const business = await c.env.DB.prepare(
    "SELECT id, name, address, phone, email, gstin, logo_key FROM businesses WHERE id = ?",
  ).bind(session.businessId).first();
  return c.json({ business });
});

api.put("/business/profile", async (c) => {
  const session = c.get("session");
  if (!canDeleteTransactions(session)) return c.json({ error: "Only an owner or administrator can edit business details." }, 403);
  const body = await c.req.json<Record<string, unknown>>();
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const address = readOptionalText(body.address, 500);
  const phone = readOptionalText(body.phone, 40);
  const email = readOptionalText(body.email, 254);
  const gstin = readOptionalText(body.gstin, 32);
  if (!name || name.length > 160 || (email && !isValidEmail(email))) {
    return c.json({ error: "Enter a business name and a valid contact email." }, 400);
  }
  await c.env.DB.prepare(
    "UPDATE businesses SET name = ?, address = ?, phone = ?, email = ?, gstin = ?, updated_at = ? WHERE id = ?",
  ).bind(name, address, phone, email, gstin, Date.now(), session.businessId).run();
  return c.json({ saved: true });
});

api.get("/business/logo", async (c) => {
  const session = c.get("session");
  const row = await c.env.DB.prepare("SELECT logo_key FROM businesses WHERE id = ?")
    .bind(session.businessId).first<{ logo_key: string | null }>();
  if (!row?.logo_key) return c.json({ error: "Business logo is not configured." }, 404);
  const object = await c.env.FILES.get(row.logo_key);
  if (!object) return c.json({ error: "Business logo is unavailable." }, 404);
  return new Response(object.body, {
    headers: {
      "Content-Type": object.httpMetadata?.contentType ?? "application/octet-stream",
      "Cache-Control": "private, max-age=300",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
});

api.post("/business/logo", async (c) => {
  const session = c.get("session");
  if (!canDeleteTransactions(session)) return c.json({ error: "Only an owner or administrator can change the business logo." }, 403);
  const form = await c.req.formData();
  const file = form.get("logo");
  const types: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
  if (!(file instanceof File) || !types[file.type] || file.size < 1 || file.size > 2 * 1024 * 1024) {
    return c.json({ error: "Upload one JPEG, PNG or WebP logo up to 2 MB." }, 400);
  }
  const key = `businesses/${session.businessId}/logos/${crypto.randomUUID()}.${types[file.type]}`;
  await c.env.FILES.put(key, file.stream(), { httpMetadata: { contentType: file.type, cacheControl: "private, max-age=300" } });
  const prior = await c.env.DB.prepare("SELECT logo_key FROM businesses WHERE id = ?")
    .bind(session.businessId).first<{ logo_key: string | null }>();
  try {
    await c.env.DB.prepare("UPDATE businesses SET logo_key = ?, updated_at = ? WHERE id = ?")
      .bind(key, Date.now(), session.businessId).run();
  } catch (cause) {
    await c.env.FILES.delete(key);
    throw cause;
  }
  if (prior?.logo_key) await c.env.FILES.delete(prior.logo_key);
  return c.json({ saved: true });
});

async function updateTransaction(c: ApiContext, type: TransactionType, id: string, body: Record<string, unknown>) {
  const session = c.get("session");
  const numberColumn = type === "sales" ? "sale_number" : "purchase_number";
  const header = await c.env.DB.prepare(
    `SELECT * FROM ${type} WHERE id = ? AND business_id = ? AND store_id = ?`,
  ).bind(id, session.businessId, session.storeId).first<Record<string, unknown>>();
  if (!header) return c.json({ error: "Transaction is unavailable in this store." }, 404);
  if (header.status === "void") return c.json({ error: "Voided transactions cannot be edited." }, 409);
  const invoice = await c.env.DB.prepare(
    `SELECT id, paid_paise, balance_paise, status FROM invoices WHERE ${type === "sales" ? "sale_id" : "purchase_id"} = ? AND business_id = ? AND store_id = ?`,
  ).bind(id, session.businessId, session.storeId).first<{ id: string; paid_paise: number; balance_paise: number; status: string }>();
  if (!invoice || invoice.status === "void") return c.json({ error: "A valid invoice is required to edit this transaction." }, 409);
  const paidPaise = Math.max(Number(invoice.paid_paise), Number(header.total_paise) - Number(invoice.balance_paise));
  const parsed = await parseTransaction(c, type, { ...body, invoiceNumber: header[numberColumn], paidPaise });
  if (!parsed.ok) return c.json({ error: parsed.error }, parsed.status);
  const { values } = parsed;
  if (values.paidPaise > values.totalPaise) return c.json({ error: "The updated total cannot be less than payments already recorded." }, 409);

  const lineTable = type === "sales" ? "sale_items" : "purchase_items";
  const idColumn = type === "sales" ? "sale_id" : "purchase_id";
  const oldLines = await c.env.DB.prepare(
    `SELECT product_id, quantity FROM ${lineTable} WHERE ${idColumn} = ? AND business_id = ? AND store_id = ?`,
  ).bind(id, session.businessId, session.storeId).all<{ product_id: string; quantity: number }>();
  const warehouse = await ensureWarehouse(c, session);
  const now = Date.now();
  const paymentStatus = getPaymentStatus(values.paidPaise, values.totalPaise);
  const statements: D1PreparedStatement[] = warehouse.insert ? [warehouse.insert] : [];
  const accounting = await ensureTransactionAccounts(c, session);
  statements.push(...await reverseTransactionJournal(c, session, type, id, `edit:${now}`, now));
  for (const oldLine of oldLines.results ?? []) {
    statements.push(insertStockMovement(
      c, session, warehouse.id, id, type, oldLine.product_id,
      type === "sales" ? Number(oldLine.quantity) : -Number(oldLine.quantity),
      `${type === "sales" ? "sale" : "purchase"}_edit_reversal`, now, String(header[numberColumn]),
    ));
  }
  for (const line of values.lines) {
    statements.push(insertStockMovement(
      c, session, warehouse.id, id, type, line.productId,
      type === "sales" ? -line.quantity : line.quantity,
      type === "sales" ? "sale" : "purchase", now, String(header[numberColumn]),
    ));
  }
  statements.push(
    c.env.DB.prepare(`DELETE FROM ${lineTable} WHERE ${idColumn} = ? AND business_id = ? AND store_id = ?`)
      .bind(id, session.businessId, session.storeId),
    ...values.lines.map((line) => insertLine(c, type, id, session, line)),
    type === "sales"
      ? c.env.DB.prepare(
        "UPDATE sales SET customer_id = ?, total_paise = ?, transaction_date = ?, paid_paise = ?, payment_status = ?, payment_method = ?, billing_address = ?, delivery_address = ?, delivery_status = ?, notes = ? " +
        "WHERE id = ? AND business_id = ? AND store_id = ?",
      ).bind(values.contact.id, values.totalPaise, values.date, values.paidPaise, paymentStatus,
        values.paymentMethod, values.billingAddress, values.deliveryAddress, values.deliveryStatus, values.notes,
        id, session.businessId, session.storeId)
      : c.env.DB.prepare(
        "UPDATE purchases SET supplier_id = ?, total_paise = ?, transaction_date = ?, paid_paise = ?, payment_status = ?, payment_method = ?, supplier_name = ?, supplier_phone = ?, supplier_address = ?, notes = ? " +
        "WHERE id = ? AND business_id = ? AND store_id = ?",
      ).bind(values.contact.id, values.totalPaise, values.date, values.paidPaise, paymentStatus,
        values.paymentMethod, values.contact.name, values.contact.phone, values.billingAddress, values.notes,
        id, session.businessId, session.storeId),
    c.env.DB.prepare(
      "UPDATE invoices SET customer_id = ?, supplier_id = ?, invoice_date = ?, total_paise = ?, paid_paise = ?, " +
      "balance_paise = ?, status = ?, billing_address = ?, delivery_address = ?, payment_method = ?, notes = ?, updated_at = ? " +
      "WHERE id = ? AND business_id = ? AND store_id = ?",
    ).bind(type === "sales" ? values.contact.id : null, type === "purchases" ? values.contact.id : null,
      values.date, values.totalPaise, values.paidPaise, values.totalPaise - values.paidPaise, paymentStatus,
      values.billingAddress, values.deliveryAddress, values.paymentMethod, values.notes, now, invoice.id,
      session.businessId, session.storeId),
    ...insertTransactionJournal(c, session, accounting, type, id, values, now, `edit:${now}`),
    auditStatement(c, session, "update", type === "sales" ? "sale" : "purchase", id,
      { invoiceNumber: header[numberColumn], totalPaise: values.totalPaise }),
  );
  try {
    await c.env.DB.batch(statements);
  } catch (cause) {
    if (isInsufficientStock(cause)) return c.json({ error: "This edit would make available stock negative." }, 409);
    if (isUniqueConflict(cause)) return c.json({ error: "The transaction conflicts with an existing record." }, 409);
    throw cause;
  }
  return c.json({ updated: true, invoiceId: invoice.id, totalPaise: values.totalPaise });
}

async function voidTransaction(c: ApiContext, type: TransactionType, id: string) {
  const session = c.get("session");
  if (!canDeleteTransactions(session)) return c.json({ error: "Only an owner or administrator can void posted transactions." }, 403);
  const numberColumn = type === "sales" ? "sale_number" : "purchase_number";
  const header = await c.env.DB.prepare(
    `SELECT * FROM ${type} WHERE id = ? AND business_id = ? AND store_id = ?`,
  ).bind(id, session.businessId, session.storeId).first<Record<string, unknown>>();
  if (!header) return c.json({ error: "Transaction is unavailable in this store." }, 404);
  if (header.status === "void") return c.json({ error: "Transaction is already void." }, 409);
  const invoice = await c.env.DB.prepare(
    `SELECT id, paid_paise, balance_paise, status FROM invoices WHERE ${type === "sales" ? "sale_id" : "purchase_id"} = ? AND business_id = ? AND store_id = ?`,
  ).bind(id, session.businessId, session.storeId).first<{ id: string; paid_paise: number; balance_paise: number; status: string }>();
  if (invoice && Number(invoice.paid_paise) > 0) {
    return c.json({ error: "A transaction with recorded payments cannot be voided. Refund or reverse its payments first." }, 409);
  }
  if (invoice) {
    const activeGatewayPayment = await c.env.DB.prepare(
      "SELECT id FROM payments WHERE invoice_id = ? AND business_id = ? AND store_id = ? AND status IN ('created', 'captured') LIMIT 1",
    ).bind(invoice.id, session.businessId, session.storeId).first();
    if (activeGatewayPayment) return c.json({ error: "Cancel or refund the linked gateway payment before voiding this invoice." }, 409);
  }
  const lineTable = type === "sales" ? "sale_items" : "purchase_items";
  const idColumn = type === "sales" ? "sale_id" : "purchase_id";
  const oldLines = await c.env.DB.prepare(
    `SELECT product_id, quantity FROM ${lineTable} WHERE ${idColumn} = ? AND business_id = ? AND store_id = ?`,
  ).bind(id, session.businessId, session.storeId).all<{ product_id: string; quantity: number }>();
  const warehouse = await ensureWarehouse(c, session);
  const now = Date.now();
  const statements: D1PreparedStatement[] = warehouse.insert ? [warehouse.insert] : [];
  statements.push(...await reverseTransactionJournal(c, session, type, id, `void:${now}`, now));
  for (const line of oldLines.results ?? []) {
    statements.push(insertStockMovement(
      c, session, warehouse.id, id, type, line.product_id,
      type === "sales" ? Number(line.quantity) : -Number(line.quantity),
      `${type === "sales" ? "sale" : "purchase"}_void_reversal`, now, String(header[numberColumn]),
    ));
  }
  statements.push(
    c.env.DB.prepare(`UPDATE ${type} SET status = 'void' WHERE id = ? AND business_id = ? AND store_id = ? AND status != 'void'`)
      .bind(id, session.businessId, session.storeId),
    ...(invoice ? [
      c.env.DB.prepare("UPDATE invoices SET status = 'void', updated_at = ? WHERE id = ? AND business_id = ? AND store_id = ? AND status != 'void'")
        .bind(now, invoice.id, session.businessId, session.storeId),
    ] : []),
    auditStatement(c, session, "void", type === "sales" ? "sale" : "purchase", id,
      { invoiceNumber: header[numberColumn] }),
  );
  try {
    await c.env.DB.batch(statements);
  } catch (cause) {
    if (isInsufficientStock(cause)) return c.json({ error: "Cannot void this purchase because the received stock has already been sold or adjusted." }, 409);
    throw cause;
  }
  return c.json({ voided: true, invoiceId: invoice?.id ?? null });
}

async function parseTransaction(
  c: ApiContext,
  type: TransactionType,
  body: Record<string, unknown>,
): Promise<{ ok: true; values: TransactionInput } | { ok: false; error: string; status: 400 | 404 }> {
  const session = c.get("session");
  const contactId = typeof body.contactId === "string" ? body.contactId.trim() : "";
  const contactTable = type === "sales" ? "customers" : "suppliers";
  if (!contactId) return { ok: false, error: type === "sales" ? "Select a customer." : "Select a supplier.", status: 400 };
  const contact = await c.env.DB.prepare(
    `SELECT id, name, phone, address FROM ${contactTable} WHERE id = ? AND business_id = ? AND store_id = ? AND active = 1`,
  ).bind(contactId, session.businessId, session.storeId).first<Contact>();
  if (!contact) return { ok: false, error: "The selected customer or supplier is unavailable in this store.", status: 404 };
  if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 100) {
    return { ok: false, error: "Add between one and 100 product lines.", status: 400 };
  }
  const lines: TransactionLine[] = [];
  for (const raw of body.items) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return { ok: false, error: "A product line is invalid.", status: 400 };
    }
    const item = raw as Record<string, unknown>;
    const productId = typeof item.productId === "string" ? item.productId.trim() : "";
    const quantity = Number(item.quantity);
    if (!productId || !Number.isFinite(quantity) || quantity <= 0 || quantity > 1_000_000_000) {
      return { ok: false, error: "Each line needs a product and a positive quantity.", status: 400 };
    }
    const product = await c.env.DB.prepare(
      "SELECT id, name, sku, unit, unit_price_paise, purchase_price_paise, discount_price_paise, gst_rate " +
      "FROM products WHERE id = ? AND business_id = ? AND store_id = ? AND active = 1",
    ).bind(productId, session.businessId, session.storeId).first<{
      id: string; name: string; sku: string | null; unit: string | null; unit_price_paise: number;
      purchase_price_paise: number; discount_price_paise: number | null; gst_rate: number;
    }>();
    if (!product) return { ok: false, error: "A selected product is not available in this store.", status: 404 };
    const priceValue = item.unitPricePaise !== undefined
      ? safeInteger(item.unitPricePaise)
      : item.unitPrice !== undefined ? parseAmountPaise(item.unitPrice, true)
        : type === "sales" ? Number(product.discount_price_paise ?? product.unit_price_paise)
          : Number(product.purchase_price_paise || product.unit_price_paise);
    const discountValue = item.discountPaise !== undefined
      ? safeInteger(item.discountPaise)
      : item.discount !== undefined ? parseAmountPaise(item.discount, true) : 0;
    const gstRate = item.gstRate === undefined ? Number(product.gst_rate) : Number(item.gstRate);
    if (priceValue === null || priceValue < 0 || discountValue === null || discountValue < 0 ||
        !Number.isFinite(gstRate) || gstRate < 0 || gstRate > 100) {
      return { ok: false, error: "Enter valid prices, discounts, and GST rates.", status: 400 };
    }
    const grossPaise = Math.round(priceValue * quantity);
    if (!Number.isSafeInteger(grossPaise) || discountValue > grossPaise) {
      return { ok: false, error: "A line discount cannot exceed its line amount.", status: 400 };
    }
    const taxablePaise = grossPaise - discountValue;
    const totalPaise = taxablePaise + Math.round(taxablePaise * gstRate / 100);
    if (!Number.isSafeInteger(totalPaise)) return { ok: false, error: "A product line total is too large.", status: 400 };
    lines.push({
      productId, productName: product.name, sku: product.sku,
      unit: product.unit ?? "Piece", quantity, unitPricePaise: priceValue,
      discountPaise: discountValue, gstRate, totalPaise,
    });
  }
  const totalPaise = lines.reduce((total, line) => total + line.totalPaise, 0);
  const subtotalPaise = lines.reduce((total, line) => total + Math.round(line.unitPricePaise * line.quantity) - line.discountPaise, 0);
  const gstPaise = totalPaise - subtotalPaise;
  if (!Number.isSafeInteger(totalPaise) || totalPaise <= 0) {
    return { ok: false, error: "Transaction total must be positive.", status: 400 };
  }
  const paidPaise = body.paidPaise !== undefined
    ? safeInteger(body.paidPaise)
    : body.paidAmount !== undefined ? parseAmountPaise(body.paidAmount, true) : 0;
  if (paidPaise === null || paidPaise < 0 || paidPaise > totalPaise) {
    return { ok: false, error: "Paid amount must be between zero and the total amount.", status: 400 };
  }
  const paymentMethod = typeof body.paymentMethod === "string" ? body.paymentMethod.trim().toLowerCase() || null : null;
  if (paymentMethod && !paymentMethods.includes(paymentMethod)) {
    return { ok: false, error: "Choose a supported payment method.", status: 400 };
  }
  const deliveryStatus = typeof body.deliveryStatus === "string" ? body.deliveryStatus.trim().toLowerCase() : "pending";
  if (type === "sales" && !deliveryStatuses.includes(deliveryStatus)) {
    return { ok: false, error: "Choose a supported delivery status.", status: 400 };
  }
  const date = parseDate(body.date ?? body.transactionDate);
  if (date === null) return { ok: false, error: "Enter a valid transaction date.", status: 400 };
  const invoiceNumber = typeof body.invoiceNumber === "string" ? body.invoiceNumber.trim() : "";
  if (invoiceNumber.length > 64 || (invoiceNumber && !/^[A-Za-z0-9][A-Za-z0-9./_-]{0,63}$/.test(invoiceNumber))) {
    return { ok: false, error: "Invoice number contains unsupported characters.", status: 400 };
  }
  const billingAddress = readOptionalText(body.billingAddress, 500) ?? contact.address;
  const deliveryAddress = type === "sales" ? readOptionalText(body.deliveryAddress, 500) : null;
  const notes = readOptionalText(body.notes, 2000);
  return {
    ok: true,
    values: {
      contact, invoiceNumber, date, billingAddress, deliveryAddress, paymentMethod,
      deliveryStatus: type === "sales" ? deliveryStatus : "pending",
      notes, paidPaise, totalPaise, subtotalPaise, gstPaise, lines,
    },
  };
}

function transactionType(value: string): TransactionType | null {
  return value === "sales" || value === "purchases" ? value : null;
}

function canWriteTransactions(session: Session) {
  return ["owner", "admin", "manager"].includes(session.role);
}

function canDeleteTransactions(session: Session) {
  return session.role === "owner" || session.role === "admin";
}

function canManageUsers(session: Session) {
  return session.role === "owner" || session.role === "admin";
}

function parseAmountPaise(value: unknown, fromRupees: boolean): number | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  if (typeof value === "string" && !value.trim()) return null;
  const amount = Number(value);
  const paise = fromRupees ? Math.round(amount * 100) : amount;
  return Number.isFinite(amount) && amount >= 0 && Number.isSafeInteger(paise) ? paise : null;
}

function safeInteger(value: unknown): number | null {
  const number = typeof value === "number" || typeof value === "string" ? Number(value) : NaN;
  return Number.isSafeInteger(number) ? number : null;
}

function parseDate(value: unknown): number | null {
  const date = typeof value === "number" ? value
    : typeof value === "string" ? Date.parse(value) : NaN;
  return Number.isFinite(date) && date > 0 && date <= Date.now() + 366 * 24 * 60 * 60 * 1000 ? Math.floor(date) : null;
}

function readOptionalText(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text ? text.slice(0, maxLength) : null;
}

function isValidEmail(email: string) {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function parseContact(body: Record<string, unknown>):
  | { ok: true; name: string; phone: string | null; email: string | null; gstin: string | null; address: string | null; city: string | null; state: string | null }
  | { ok: false; error: string } {
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const phone = readOptionalText(body.phone, 40);
  const email = readOptionalText(body.email, 254)?.toLowerCase() ?? null;
  const gstin = readOptionalText(body.gstin, 32);
  const address = readOptionalText(body.address, 500);
  const city = readOptionalText(body.city, 100);
  const state = readOptionalText(body.state, 100);
  if (!name || name.length > 160 || (email && !isValidEmail(email))) {
    return { ok: false, error: "Enter a contact name and a valid email address." };
  }
  return { ok: true, name, phone, email, gstin, address, city, state };
}

function parseUser(body: Record<string, unknown>, requirePassword: boolean):
  | { ok: true; name: string; email: string; phone: string | null; role: string; active: boolean; password: string | null }
  | { ok: false; error: string } {
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const phone = readOptionalText(body.phone, 40);
  const role = typeof body.role === "string" ? body.role.trim().toLowerCase() : "";
  const active = body.active === undefined ? true
    : body.active === true || body.active === 1 || body.active === "1" || body.active === "true";
  const password = typeof body.password === "string" && body.password ? body.password : null;
  if (!name || name.length > 160 || !isValidEmail(email) ||
      !["admin", "manager", "staff"].includes(role) ||
      (requirePassword && !password) ||
      (password !== null && (password.length < 12 || new TextEncoder().encode(password).length > 72))) {
    return { ok: false, error: "Enter a name, valid email, supported role, and a password of 12–72 bytes when creating or changing credentials." };
  }
  return { ok: true, name, email, phone, role, active, password };
}

async function allocateInvoiceNumber(c: ApiContext, prefix: string, date: number) {
  const session = c.get("session");
  const year = new Date(date).getUTCFullYear();
  await c.env.DB.prepare(
    "INSERT INTO invoice_sequences (id, business_id, store_id, prefix, next_number) VALUES (?, ?, ?, ?, 1) " +
    "ON CONFLICT (business_id, store_id, prefix) DO NOTHING",
  ).bind(crypto.randomUUID(), session.businessId, session.storeId, prefix).run();
  const result = await c.env.DB.prepare(
    "UPDATE invoice_sequences SET next_number = next_number + 1 WHERE business_id = ? AND store_id = ? AND prefix = ? RETURNING next_number - 1 AS allocated",
  ).bind(session.businessId, session.storeId, prefix).first<{ allocated: number }>();
  if (!result || !Number.isSafeInteger(result.allocated)) throw new Error("Invoice number sequence could not be allocated.");
  return `${prefix}-${year}-${String(result.allocated).padStart(6, "0")}`;
}

function getPaymentStatus(paidPaise: number, totalPaise: number) {
  if (paidPaise <= 0) return "unpaid";
  return paidPaise >= totalPaise ? "paid" : "partial";
}

async function ensureWarehouse(c: ApiContext, session: Session) {
  const existing = await c.env.DB.prepare(
    "SELECT id FROM warehouses WHERE business_id = ? AND store_id = ? ORDER BY name LIMIT 1",
  ).bind(session.businessId, session.storeId).first<{ id: string }>();
  if (existing) return { id: existing.id, insert: null as D1PreparedStatement | null };
  const id = crypto.randomUUID();
  const insert = c.env.DB.prepare(
    "INSERT INTO warehouses (id, business_id, store_id, name) VALUES (?, ?, ?, 'Main Warehouse')",
  ).bind(id, session.businessId, session.storeId);
  return { id, insert };
}

function insertLine(c: ApiContext, type: TransactionType, transactionId: string, session: Session, line: TransactionLine) {
  const table = type === "sales" ? "sale_items" : "purchase_items";
  const foreignKey = type === "sales" ? "sale_id" : "purchase_id";
  return c.env.DB.prepare(
    `INSERT INTO ${table} (id, business_id, store_id, ${foreignKey}, product_id, quantity, unit_price_paise, gst_rate, total_paise, discount_paise, product_name, sku, unit) ` +
    "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
  ).bind(crypto.randomUUID(), session.businessId, session.storeId, transactionId, line.productId, line.quantity,
    line.unitPricePaise, line.gstRate, line.totalPaise, line.discountPaise, line.productName, line.sku, line.unit);
}

function insertStockMovement(
  c: ApiContext,
  session: Session,
  warehouseId: string,
  referenceId: string,
  type: TransactionType,
  productId: string,
  quantity: number,
  movementType: string,
  createdAt: number,
  reference: string,
) {
  return c.env.DB.prepare(
    "INSERT INTO stock_movements (id, business_id, store_id, warehouse_id, product_id, quantity, movement_type, reference_type, reference_id, notes, created_at) " +
    "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
  ).bind(crypto.randomUUID(), session.businessId, session.storeId, warehouseId, productId, quantity,
    movementType, type, referenceId, `Invoice ${reference}`, createdAt);
}

function insertTransactionPayment(
  c: ApiContext,
  session: Session,
  paymentRowId: string,
  type: TransactionType,
  transactionId: string,
  amountPaise: number,
  paymentMethod: string,
  idempotencyKey: string,
  createdAt: number,
) {
  return c.env.DB.prepare(
    "INSERT INTO transaction_payments (id, business_id, store_id, sale_id, purchase_id, amount_paise, payment_method, idempotency_key, created_by, created_at) " +
    "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
  ).bind(paymentRowId, session.businessId, session.storeId,
    type === "sales" ? transactionId : null, type === "purchases" ? transactionId : null,
    amountPaise, paymentMethod, idempotencyKey, session.sub, createdAt);
}

function auditStatement(
  c: ApiContext,
  session: Session,
  action: string,
  entityType: string,
  entityId: string,
  metadata: Record<string, unknown>,
) {
  return c.env.DB.prepare(
    "INSERT INTO audit_logs (id, business_id, store_id, user_id, action, entity_type, entity_id, metadata, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
  ).bind(crypto.randomUUID(), session.businessId, session.storeId, session.sub,
    action, entityType, entityId, JSON.stringify(metadata), Date.now());
}

async function ensureTransactionAccounts(c: ApiContext, session: Session) {
  const definitions = [
    ["ACCOUNTS_RECEIVABLE", "Accounts Receivable", "asset"],
    ["ACCOUNTS_PAYABLE", "Accounts Payable", "liability"],
    ["SALES_REVENUE", "Sales Revenue", "income"],
    ["PURCHASES", "Purchases", "expense"],
    ["GST_OUTPUT", "GST Payable", "liability"],
    ["GST_INPUT", "GST Input Credit", "asset"],
    ["CASH", "Cash", "asset"],
    ["BANK", "Bank", "asset"],
  ] as const;
  await c.env.DB.batch(definitions.map(([code, name, kind]) =>
    c.env.DB.prepare(
      "INSERT INTO accounts (id, business_id, account_code, name, account_type) VALUES (?, ?, ?, ?, ?) " +
      "ON CONFLICT (business_id, account_code) DO NOTHING",
    ).bind(crypto.randomUUID(), session.businessId, code, name, kind),
  ));
  const rows = await c.env.DB.prepare(
    "SELECT account_code, id FROM accounts WHERE business_id = ? AND account_code IN " +
    "('ACCOUNTS_RECEIVABLE', 'ACCOUNTS_PAYABLE', 'SALES_REVENUE', 'PURCHASES', 'GST_OUTPUT', 'GST_INPUT', 'CASH', 'BANK') AND active = 1",
  ).bind(session.businessId).all<{ account_code: string; id: string }>();
  const accounts = new Map((rows.results ?? []).map((row) => [row.account_code, row.id]));
  if (definitions.some(([code]) => !accounts.has(code))) {
    throw new Error("Required transaction ledger accounts could not be configured.");
  }
  return accounts;
}

function insertTransactionJournal(
  c: ApiContext,
  session: Session,
  accounts: Map<string, string>,
  type: TransactionType,
  id: string,
  values: TransactionInput,
  postedAt: number,
  referenceSuffix?: string,
) {
  const entryId = crypto.randomUUID();
  const referenceType = referenceSuffix ? `${type}_edit` : type;
  const referenceId = referenceSuffix ? `${id}:${referenceSuffix}` : id;
  const entries = [
    c.env.DB.prepare(
      "INSERT INTO journal_entries (id, business_id, store_id, reference_type, reference_id, posted_at) VALUES (?, ?, ?, ?, ?, ?)",
    ).bind(entryId, session.businessId, session.storeId, referenceType, referenceId, postedAt),
  ];
  const lineAmounts = type === "sales"
    ? [
      [accounts.get("ACCOUNTS_RECEIVABLE")!, values.totalPaise, 0],
      [accounts.get("SALES_REVENUE")!, 0, values.subtotalPaise],
      [accounts.get("GST_OUTPUT")!, 0, values.gstPaise],
    ]
    : [
      [accounts.get("PURCHASES")!, values.subtotalPaise, 0],
      [accounts.get("GST_INPUT")!, values.gstPaise, 0],
      [accounts.get("ACCOUNTS_PAYABLE")!, 0, values.totalPaise],
    ];
  for (const [accountId, debit, credit] of lineAmounts) {
    if (debit === 0 && credit === 0) continue;
    entries.push(c.env.DB.prepare(
      "INSERT INTO journal_lines (id, business_id, store_id, journal_entry_id, account_id, debit_paise, credit_paise) VALUES (?, ?, ?, ?, ?, ?, ?)",
    ).bind(crypto.randomUUID(), session.businessId, session.storeId, entryId, accountId, debit, credit));
  }
  return entries;
}

function insertPaymentJournal(
  c: ApiContext,
  session: Session,
  accounts: Map<string, string>,
  type: TransactionType,
  paymentRowId: string,
  amountPaise: number,
  paymentMethod: string,
  postedAt: number,
) {
  const entryId = crypto.randomUUID();
  const moneyAccount = ["upi", "card", "net-banking"].includes(paymentMethod) ? "BANK" : "CASH";
  const debitAccount = type === "sales" ? moneyAccount : "ACCOUNTS_PAYABLE";
  const creditAccount = type === "sales" ? "ACCOUNTS_RECEIVABLE" : moneyAccount;
  return [
    c.env.DB.prepare(
      "INSERT INTO journal_entries (id, business_id, store_id, reference_type, reference_id, posted_at) " +
      "SELECT ?, ?, ?, 'transaction_payment', ?, ? WHERE EXISTS (SELECT 1 FROM transaction_payments WHERE id = ? AND business_id = ? AND store_id = ?)",
    ).bind(entryId, session.businessId, session.storeId, paymentRowId, postedAt, paymentRowId, session.businessId, session.storeId),
    c.env.DB.prepare(
      "INSERT INTO journal_lines (id, business_id, store_id, journal_entry_id, account_id, debit_paise, credit_paise) " +
      "SELECT ?, ?, ?, ?, ?, ?, 0 WHERE EXISTS (SELECT 1 FROM journal_entries WHERE id = ?)",
    ).bind(crypto.randomUUID(), session.businessId, session.storeId, entryId, accounts.get(debitAccount), amountPaise, entryId),
    c.env.DB.prepare(
      "INSERT INTO journal_lines (id, business_id, store_id, journal_entry_id, account_id, debit_paise, credit_paise) " +
      "SELECT ?, ?, ?, ?, ?, 0, ? WHERE EXISTS (SELECT 1 FROM journal_entries WHERE id = ?)",
    ).bind(crypto.randomUUID(), session.businessId, session.storeId, entryId, accounts.get(creditAccount), amountPaise, entryId),
  ];
}

async function reverseTransactionJournal(
  c: ApiContext,
  session: Session,
  type: TransactionType,
  transactionId: string,
  reversalReference: string,
  postedAt: number,
) {
  const result = await c.env.DB.prepare(
    "SELECT jl.account_id, SUM(jl.debit_paise) - SUM(jl.credit_paise) AS net_paise " +
    "FROM journal_lines jl JOIN journal_entries je ON je.id = jl.journal_entry_id " +
    "WHERE je.business_id = ? AND je.store_id = ? AND je.reference_type IN (?, ?, ?) " +
    "AND (je.reference_id = ? OR je.reference_id LIKE ?) GROUP BY jl.account_id HAVING net_paise != 0",
  ).bind(session.businessId, session.storeId, type, `${type}_edit`, `${type}_reversal`,
    transactionId, `${transactionId}:%`).all<{ account_id: string; net_paise: number }>();
  if (!result.results?.length) return [];
  const entryId = crypto.randomUUID();
  const statements: D1PreparedStatement[] = [
    c.env.DB.prepare(
      "INSERT INTO journal_entries (id, business_id, store_id, reference_type, reference_id, posted_at) VALUES (?, ?, ?, ?, ?, ?)",
    ).bind(entryId, session.businessId, session.storeId, `${type}_reversal`,
      `${transactionId}:${reversalReference}`, postedAt),
  ];
  for (const line of result.results) {
    const net = Number(line.net_paise);
    statements.push(c.env.DB.prepare(
      "INSERT INTO journal_lines (id, business_id, store_id, journal_entry_id, account_id, debit_paise, credit_paise) VALUES (?, ?, ?, ?, ?, ?, ?)",
    ).bind(crypto.randomUUID(), session.businessId, session.storeId, entryId, line.account_id,
      net < 0 ? -net : 0, net > 0 ? net : 0));
  }
  return statements;
}

function isInsufficientStock(cause: unknown) {
  return cause instanceof Error && /insufficient_stock/i.test(cause.message);
}

function isUniqueConflict(cause: unknown) {
  return cause instanceof Error && /UNIQUE constraint failed/i.test(cause.message);
}

export default api;
