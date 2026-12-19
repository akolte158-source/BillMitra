ALTER TABLE businesses ADD COLUMN address TEXT;
ALTER TABLE businesses ADD COLUMN phone TEXT;
ALTER TABLE businesses ADD COLUMN email TEXT;
ALTER TABLE businesses ADD COLUMN logo_key TEXT;

ALTER TABLE users ADD COLUMN phone TEXT;

ALTER TABLE customers ADD COLUMN address TEXT;
ALTER TABLE customers ADD COLUMN city TEXT;
ALTER TABLE customers ADD COLUMN state TEXT;
ALTER TABLE customers ADD COLUMN active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1));

ALTER TABLE suppliers ADD COLUMN address TEXT;
ALTER TABLE suppliers ADD COLUMN city TEXT;
ALTER TABLE suppliers ADD COLUMN state TEXT;
ALTER TABLE suppliers ADD COLUMN active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1));

ALTER TABLE sales ADD COLUMN transaction_date INTEGER NOT NULL DEFAULT 0;
ALTER TABLE sales ADD COLUMN paid_paise INTEGER NOT NULL DEFAULT 0 CHECK (paid_paise >= 0);
ALTER TABLE sales ADD COLUMN payment_status TEXT NOT NULL DEFAULT 'unpaid';
ALTER TABLE sales ADD COLUMN payment_method TEXT;
ALTER TABLE sales ADD COLUMN billing_address TEXT;
ALTER TABLE sales ADD COLUMN delivery_address TEXT;
ALTER TABLE sales ADD COLUMN delivery_status TEXT NOT NULL DEFAULT 'pending';
ALTER TABLE sales ADD COLUMN notes TEXT;
ALTER TABLE sales ADD COLUMN idempotency_key TEXT;

ALTER TABLE purchases ADD COLUMN transaction_date INTEGER NOT NULL DEFAULT 0;
ALTER TABLE purchases ADD COLUMN paid_paise INTEGER NOT NULL DEFAULT 0 CHECK (paid_paise >= 0);
ALTER TABLE purchases ADD COLUMN payment_status TEXT NOT NULL DEFAULT 'unpaid';
ALTER TABLE purchases ADD COLUMN payment_method TEXT;
ALTER TABLE purchases ADD COLUMN supplier_name TEXT;
ALTER TABLE purchases ADD COLUMN supplier_phone TEXT;
ALTER TABLE purchases ADD COLUMN supplier_address TEXT;
ALTER TABLE purchases ADD COLUMN notes TEXT;
ALTER TABLE purchases ADD COLUMN idempotency_key TEXT;

ALTER TABLE sale_items ADD COLUMN discount_paise INTEGER NOT NULL DEFAULT 0 CHECK (discount_paise >= 0);
ALTER TABLE sale_items ADD COLUMN product_name TEXT;
ALTER TABLE sale_items ADD COLUMN sku TEXT;
ALTER TABLE sale_items ADD COLUMN unit TEXT;

ALTER TABLE purchase_items ADD COLUMN discount_paise INTEGER NOT NULL DEFAULT 0 CHECK (discount_paise >= 0);
ALTER TABLE purchase_items ADD COLUMN product_name TEXT;
ALTER TABLE purchase_items ADD COLUMN sku TEXT;
ALTER TABLE purchase_items ADD COLUMN unit TEXT;

ALTER TABLE invoices ADD COLUMN invoice_type TEXT NOT NULL DEFAULT 'sales';
ALTER TABLE invoices ADD COLUMN sale_id TEXT REFERENCES sales(id);
ALTER TABLE invoices ADD COLUMN purchase_id TEXT REFERENCES purchases(id);
ALTER TABLE invoices ADD COLUMN supplier_id TEXT REFERENCES suppliers(id);
ALTER TABLE invoices ADD COLUMN invoice_date INTEGER NOT NULL DEFAULT 0;
ALTER TABLE invoices ADD COLUMN paid_paise INTEGER NOT NULL DEFAULT 0 CHECK (paid_paise >= 0);
ALTER TABLE invoices ADD COLUMN billing_address TEXT;
ALTER TABLE invoices ADD COLUMN delivery_address TEXT;
ALTER TABLE invoices ADD COLUMN payment_method TEXT;
ALTER TABLE invoices ADD COLUMN notes TEXT;

UPDATE sales SET transaction_date = created_at;
UPDATE purchases SET transaction_date = created_at;
UPDATE invoices SET invoice_date = created_at, paid_paise = total_paise - balance_paise;
UPDATE invoices
SET sale_id = (
  SELECT s.id FROM sales s
  WHERE s.business_id = invoices.business_id
    AND s.store_id = invoices.store_id
    AND s.sale_number = REPLACE(invoices.invoice_number, 'INV-', 'SAL-')
  LIMIT 1
)
WHERE invoice_type = 'sales'
  AND sale_id IS NULL
  AND EXISTS (
    SELECT 1 FROM sales s
    WHERE s.business_id = invoices.business_id
      AND s.store_id = invoices.store_id
      AND s.sale_number = REPLACE(invoices.invoice_number, 'INV-', 'SAL-')
  );
UPDATE sales
SET paid_paise = (SELECT i.paid_paise FROM invoices i WHERE i.sale_id = sales.id AND i.business_id = sales.business_id AND i.store_id = sales.store_id),
    payment_status = (SELECT i.status FROM invoices i WHERE i.sale_id = sales.id AND i.business_id = sales.business_id AND i.store_id = sales.store_id)
WHERE EXISTS (SELECT 1 FROM invoices i WHERE i.sale_id = sales.id AND i.business_id = sales.business_id AND i.store_id = sales.store_id);

CREATE UNIQUE INDEX invoices_sale_idx ON invoices(business_id, store_id, sale_id) WHERE sale_id IS NOT NULL;
CREATE UNIQUE INDEX invoices_purchase_idx ON invoices(business_id, store_id, purchase_id) WHERE purchase_id IS NOT NULL;
CREATE INDEX invoices_type_date_idx ON invoices(business_id, store_id, invoice_type, invoice_date);
CREATE UNIQUE INDEX sales_idempotency_idx ON sales(business_id, store_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE UNIQUE INDEX purchases_idempotency_idx ON purchases(business_id, store_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX sales_customer_date_idx ON sales(business_id, store_id, customer_id, transaction_date);
CREATE INDEX purchases_supplier_date_idx ON purchases(business_id, store_id, supplier_id, transaction_date);

CREATE TABLE transaction_payments (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL REFERENCES businesses(id),
  store_id TEXT NOT NULL,
  sale_id TEXT REFERENCES sales(id),
  purchase_id TEXT REFERENCES purchases(id),
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  payment_method TEXT NOT NULL,
  reference TEXT,
  idempotency_key TEXT NOT NULL,
  created_by TEXT REFERENCES users(id),
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  CHECK ((sale_id IS NULL) <> (purchase_id IS NULL)),
  UNIQUE (business_id, store_id, idempotency_key),
  FOREIGN KEY (business_id, store_id) REFERENCES stores(business_id, id)
);
CREATE INDEX transaction_payments_sale_idx ON transaction_payments(business_id, store_id, sale_id, created_at);
CREATE INDEX transaction_payments_purchase_idx ON transaction_payments(business_id, store_id, purchase_id, created_at);
