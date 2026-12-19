PRAGMA foreign_keys = ON;

CREATE TABLE businesses (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  gstin TEXT,
  currency TEXT NOT NULL DEFAULT 'INR',
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);

CREATE TABLE stores (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL REFERENCES businesses(id),
  name TEXT NOT NULL,
  address TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  UNIQUE (business_id, id)
);
CREATE INDEX stores_business_idx ON stores(business_id);

CREATE TABLE roles (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL REFERENCES businesses(id),
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  UNIQUE (business_id, name)
);

CREATE TABLE permissions (
  id TEXT PRIMARY KEY NOT NULL,
  role_id TEXT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission TEXT NOT NULL,
  UNIQUE (role_id, permission)
);

CREATE TABLE users (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL REFERENCES businesses(id),
  store_id TEXT,
  role_id TEXT REFERENCES roles(id),
  name TEXT NOT NULL,
  email TEXT NOT NULL COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'owner',
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  FOREIGN KEY (business_id, store_id) REFERENCES stores(business_id, id)
);
CREATE UNIQUE INDEX users_email_idx ON users(email);
CREATE INDEX users_scope_idx ON users(business_id, store_id);

CREATE TABLE categories (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL REFERENCES businesses(id),
  store_id TEXT,
  name TEXT NOT NULL,
  parent_id TEXT REFERENCES categories(id),
  FOREIGN KEY (business_id, store_id) REFERENCES stores(business_id, id)
);
CREATE INDEX categories_scope_idx ON categories(business_id, store_id);

CREATE TABLE units (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL REFERENCES businesses(id),
  name TEXT NOT NULL,
  abbreviation TEXT NOT NULL,
  UNIQUE (business_id, abbreviation)
);

CREATE TABLE products (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL REFERENCES businesses(id),
  store_id TEXT,
  category_id TEXT REFERENCES categories(id),
  unit_id TEXT REFERENCES units(id),
  name TEXT NOT NULL,
  sku TEXT,
  unit_price_paise INTEGER NOT NULL DEFAULT 0 CHECK (unit_price_paise >= 0),
  gst_rate REAL NOT NULL DEFAULT 0 CHECK (gst_rate BETWEEN 0 AND 100),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  FOREIGN KEY (business_id, store_id) REFERENCES stores(business_id, id)
);
CREATE INDEX products_scope_idx ON products(business_id, store_id);
CREATE UNIQUE INDEX products_sku_idx ON products(business_id, store_id, sku) WHERE sku IS NOT NULL;

CREATE TABLE warehouses (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL REFERENCES businesses(id),
  store_id TEXT NOT NULL,
  name TEXT NOT NULL,
  FOREIGN KEY (business_id, store_id) REFERENCES stores(business_id, id),
  UNIQUE (business_id, store_id, name)
);

CREATE TABLE stock_movements (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL REFERENCES businesses(id),
  store_id TEXT NOT NULL,
  warehouse_id TEXT NOT NULL REFERENCES warehouses(id),
  product_id TEXT NOT NULL REFERENCES products(id),
  quantity REAL NOT NULL CHECK (quantity <> 0),
  movement_type TEXT NOT NULL,
  reference_type TEXT,
  reference_id TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  FOREIGN KEY (business_id, store_id) REFERENCES stores(business_id, id)
);
CREATE INDEX stock_movements_scope_idx ON stock_movements(business_id, store_id, product_id, created_at);

CREATE TABLE customers (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL REFERENCES businesses(id),
  store_id TEXT,
  name TEXT NOT NULL,
  phone TEXT,
  email TEXT,
  gstin TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  FOREIGN KEY (business_id, store_id) REFERENCES stores(business_id, id)
);
CREATE INDEX customers_scope_idx ON customers(business_id, store_id);

CREATE TABLE suppliers (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL REFERENCES businesses(id),
  store_id TEXT,
  name TEXT NOT NULL,
  phone TEXT,
  email TEXT,
  gstin TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  FOREIGN KEY (business_id, store_id) REFERENCES stores(business_id, id)
);
CREATE INDEX suppliers_scope_idx ON suppliers(business_id, store_id);

CREATE TABLE sales (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL REFERENCES businesses(id),
  store_id TEXT NOT NULL REFERENCES stores(id),
  customer_id TEXT REFERENCES customers(id),
  sale_number TEXT NOT NULL,
  total_paise INTEGER NOT NULL CHECK (total_paise >= 0),
  status TEXT NOT NULL DEFAULT 'draft',
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  UNIQUE (business_id, sale_number)
);
CREATE INDEX sales_scope_idx ON sales(business_id, store_id, created_at);

CREATE TABLE sale_items (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL REFERENCES businesses(id),
  store_id TEXT NOT NULL REFERENCES stores(id),
  sale_id TEXT NOT NULL REFERENCES sales(id),
  product_id TEXT NOT NULL REFERENCES products(id),
  quantity REAL NOT NULL CHECK (quantity > 0),
  unit_price_paise INTEGER NOT NULL CHECK (unit_price_paise >= 0),
  gst_rate REAL NOT NULL DEFAULT 0 CHECK (gst_rate BETWEEN 0 AND 100),
  total_paise INTEGER NOT NULL CHECK (total_paise >= 0)
);

CREATE TABLE purchases (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL REFERENCES businesses(id),
  store_id TEXT NOT NULL REFERENCES stores(id),
  supplier_id TEXT REFERENCES suppliers(id),
  purchase_number TEXT NOT NULL,
  total_paise INTEGER NOT NULL CHECK (total_paise >= 0),
  status TEXT NOT NULL DEFAULT 'draft',
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  UNIQUE (business_id, purchase_number)
);
CREATE INDEX purchases_scope_idx ON purchases(business_id, store_id, created_at);

CREATE TABLE purchase_items (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL REFERENCES businesses(id),
  store_id TEXT NOT NULL REFERENCES stores(id),
  purchase_id TEXT NOT NULL REFERENCES purchases(id),
  product_id TEXT NOT NULL REFERENCES products(id),
  quantity REAL NOT NULL CHECK (quantity > 0),
  unit_price_paise INTEGER NOT NULL CHECK (unit_price_paise >= 0),
  gst_rate REAL NOT NULL DEFAULT 0 CHECK (gst_rate BETWEEN 0 AND 100),
  total_paise INTEGER NOT NULL CHECK (total_paise >= 0)
);

CREATE TABLE invoice_sequences (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL REFERENCES businesses(id),
  store_id TEXT NOT NULL REFERENCES stores(id),
  prefix TEXT NOT NULL DEFAULT 'INV',
  next_number INTEGER NOT NULL DEFAULT 1 CHECK (next_number > 0),
  UNIQUE (business_id, store_id, prefix)
);

CREATE TABLE invoices (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL REFERENCES businesses(id),
  store_id TEXT NOT NULL REFERENCES stores(id),
  customer_id TEXT REFERENCES customers(id),
  invoice_number TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  total_paise INTEGER NOT NULL CHECK (total_paise >= 0),
  balance_paise INTEGER NOT NULL CHECK (balance_paise >= 0 AND balance_paise <= total_paise),
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  UNIQUE (business_id, invoice_number),
  UNIQUE (business_id, store_id, id)
);
CREATE INDEX invoices_scope_idx ON invoices(business_id, store_id, created_at);

CREATE TABLE accounts (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL REFERENCES businesses(id),
  account_code TEXT NOT NULL,
  name TEXT NOT NULL,
  account_type TEXT NOT NULL,
  parent_id TEXT REFERENCES accounts(id),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  UNIQUE (business_id, account_code)
);

CREATE TABLE account_groups (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL REFERENCES businesses(id),
  name TEXT NOT NULL,
  nature TEXT NOT NULL,
  UNIQUE (business_id, name)
);

CREATE TABLE ledgers (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL REFERENCES businesses(id),
  store_id TEXT,
  account_id TEXT NOT NULL REFERENCES accounts(id),
  opening_balance_paise INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (business_id, store_id) REFERENCES stores(business_id, id),
  UNIQUE (business_id, store_id, account_id)
);

CREATE TABLE vouchers (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL REFERENCES businesses(id),
  store_id TEXT NOT NULL REFERENCES stores(id),
  voucher_type TEXT NOT NULL,
  voucher_number TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  UNIQUE (business_id, store_id, voucher_type, voucher_number)
);

CREATE TABLE journal_entries (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL REFERENCES businesses(id),
  store_id TEXT NOT NULL REFERENCES stores(id),
  reference_type TEXT NOT NULL,
  reference_id TEXT NOT NULL,
  posted_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  UNIQUE (business_id, reference_type, reference_id)
);
CREATE INDEX journal_scope_idx ON journal_entries(business_id, store_id, posted_at);

CREATE TABLE journal_lines (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL REFERENCES businesses(id),
  store_id TEXT NOT NULL REFERENCES stores(id),
  journal_entry_id TEXT NOT NULL REFERENCES journal_entries(id),
  account_id TEXT NOT NULL REFERENCES accounts(id),
  debit_paise INTEGER NOT NULL DEFAULT 0 CHECK (debit_paise >= 0),
  credit_paise INTEGER NOT NULL DEFAULT 0 CHECK (credit_paise >= 0),
  CHECK ((debit_paise = 0) <> (credit_paise = 0)),
  UNIQUE (journal_entry_id, account_id)
);
CREATE INDEX journal_lines_entry_idx ON journal_lines(business_id, journal_entry_id);

CREATE TABLE payments (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL REFERENCES businesses(id),
  store_id TEXT NOT NULL REFERENCES stores(id),
  invoice_id TEXT NOT NULL REFERENCES invoices(id),
  razorpay_order_id TEXT NOT NULL UNIQUE,
  razorpay_payment_id TEXT UNIQUE,
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  status TEXT NOT NULL DEFAULT 'created',
  idempotency_key TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  UNIQUE (business_id, idempotency_key),
  FOREIGN KEY (business_id, store_id, invoice_id) REFERENCES invoices(business_id, store_id, id)
);
CREATE INDEX payments_scope_idx ON payments(business_id, store_id, invoice_id);
CREATE UNIQUE INDEX one_open_payment_per_invoice_idx ON payments(business_id, store_id, invoice_id) WHERE status = 'created';

CREATE TABLE payment_transactions (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL REFERENCES businesses(id),
  store_id TEXT NOT NULL REFERENCES stores(id),
  payment_id TEXT NOT NULL REFERENCES payments(id),
  transaction_type TEXT NOT NULL,
  gateway_reference TEXT,
  amount_paise INTEGER NOT NULL CHECK (amount_paise >= 0),
  status TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
CREATE INDEX payment_transactions_scope_idx ON payment_transactions(business_id, store_id, payment_id);
CREATE UNIQUE INDEX payment_transaction_ref_idx ON payment_transactions(payment_id, transaction_type, gateway_reference);

CREATE TABLE payment_webhook_events (
  id TEXT PRIMARY KEY NOT NULL,
  event_id TEXT NOT NULL UNIQUE,
  event_type TEXT NOT NULL,
  payload TEXT NOT NULL,
  processed_at INTEGER,
  received_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);

CREATE TABLE refunds (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL REFERENCES businesses(id),
  store_id TEXT NOT NULL REFERENCES stores(id),
  payment_id TEXT NOT NULL REFERENCES payments(id),
  razorpay_refund_id TEXT UNIQUE,
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  status TEXT NOT NULL DEFAULT 'pending',
  idempotency_key TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  UNIQUE (business_id, idempotency_key)
);

CREATE TABLE expenses (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL REFERENCES businesses(id),
  store_id TEXT NOT NULL REFERENCES stores(id),
  account_id TEXT REFERENCES accounts(id),
  amount_paise INTEGER NOT NULL CHECK (amount_paise >= 0),
  description TEXT NOT NULL,
  incurred_at INTEGER NOT NULL
);

CREATE TABLE tax_rates (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL REFERENCES businesses(id),
  name TEXT NOT NULL,
  rate REAL NOT NULL CHECK (rate BETWEEN 0 AND 100),
  UNIQUE (business_id, name)
);

CREATE TABLE gst_records (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL REFERENCES businesses(id),
  store_id TEXT NOT NULL REFERENCES stores(id),
  reference_type TEXT NOT NULL,
  reference_id TEXT NOT NULL,
  taxable_paise INTEGER NOT NULL CHECK (taxable_paise >= 0),
  cgst_paise INTEGER NOT NULL DEFAULT 0 CHECK (cgst_paise >= 0),
  sgst_paise INTEGER NOT NULL DEFAULT 0 CHECK (sgst_paise >= 0),
  igst_paise INTEGER NOT NULL DEFAULT 0 CHECK (igst_paise >= 0),
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
CREATE INDEX gst_records_scope_idx ON gst_records(business_id, store_id, created_at);

CREATE TABLE ecommerce_orders (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL REFERENCES businesses(id),
  store_id TEXT NOT NULL REFERENCES stores(id),
  customer_id TEXT REFERENCES customers(id),
  order_number TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  total_paise INTEGER NOT NULL CHECK (total_paise >= 0),
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  UNIQUE (business_id, order_number)
);

CREATE TABLE subscriptions (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL REFERENCES businesses(id),
  plan_name TEXT NOT NULL,
  status TEXT NOT NULL,
  current_period_end INTEGER,
  provider_reference TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);

CREATE TABLE audit_logs (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL REFERENCES businesses(id),
  store_id TEXT,
  user_id TEXT REFERENCES users(id),
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  metadata TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  FOREIGN KEY (business_id, store_id) REFERENCES stores(business_id, id)
);
CREATE INDEX audit_logs_scope_idx ON audit_logs(business_id, store_id, created_at);

CREATE TABLE notifications (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL REFERENCES businesses(id),
  store_id TEXT,
  user_id TEXT REFERENCES users(id),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  read_at INTEGER,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  FOREIGN KEY (business_id, store_id) REFERENCES stores(business_id, id)
);
