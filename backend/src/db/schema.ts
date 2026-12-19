import { integer, real, sqliteTable, text, uniqueIndex, index } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";

const id = () => text("id").primaryKey().$defaultFn(() => crypto.randomUUID());
const timestamps = () => ({
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull().$defaultFn(() => new Date()),
});

export const businesses = sqliteTable("businesses", {
  id: id(), name: text("name").notNull(), gstin: text("gstin"), address: text("address"), phone: text("phone"),
  email: text("email"), logoKey: text("logo_key"), currency: text("currency").notNull().default("INR"),
  ...timestamps(),
});
export const stores = sqliteTable("stores", {
  id: id(), businessId: text("business_id").notNull().references(() => businesses.id),
  name: text("name").notNull(), ...timestamps(),
}, (table) => [index("stores_business_idx").on(table.businessId)]);
export const users = sqliteTable("users", {
  id: id(), businessId: text("business_id").notNull().references(() => businesses.id),
  storeId: text("store_id").references(() => stores.id), name: text("name").notNull(),
  email: text("email").notNull(), passwordHash: text("password_hash").notNull(),
  emailVerifiedAt: integer("email_verified_at"),
  role: text("role").notNull().default("owner"), active: integer("active", { mode: "boolean" }).notNull().default(true),
  ...timestamps(),
  phone: text("phone"),
}, (table) => [
  uniqueIndex("users_email_idx").on(table.email),
  uniqueIndex("users_email_ci_unique_idx").on(sql`${table.email} COLLATE NOCASE`),
]);
export const authSessions = sqliteTable("auth_sessions", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: integer("expires_at").notNull(),
  createdAt: integer("created_at").notNull(),
  revokedAt: integer("revoked_at"),
}, (table) => [
  index("auth_sessions_user_idx").on(table.userId),
  index("auth_sessions_expiry_idx").on(table.expiresAt),
]);
export const emailVerificationTokens = sqliteTable("email_verification_tokens", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull(),
  expiresAt: integer("expires_at").notNull(),
  usedAt: integer("used_at"),
  createdAt: integer("created_at").notNull(),
}, (table) => [
  uniqueIndex("email_verification_token_hash_idx").on(table.tokenHash),
  index("email_verification_user_idx").on(table.userId),
]);
export const passwordResetTokens = sqliteTable("password_reset_tokens", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull(),
  expiresAt: integer("expires_at").notNull(),
  usedAt: integer("used_at"),
  claimId: text("claim_id"),
  createdAt: integer("created_at").notNull(),
}, (table) => [
  uniqueIndex("password_reset_token_hash_idx").on(table.tokenHash),
  index("password_reset_user_idx").on(table.userId),
]);
export const products = sqliteTable("products", {
  id: id(), businessId: text("business_id").notNull().references(() => businesses.id),
  storeId: text("store_id").references(() => stores.id), categoryId: text("category_id"),
  unitId: text("unit_id"), name: text("name").notNull(), description: text("description"),
  sku: text("sku"), brand: text("brand"), barcode: text("barcode"), unit: text("unit").notNull().default("Piece"),
  purchasePricePaise: integer("purchase_price_paise").notNull().default(0),
  unitPricePaise: integer("unit_price_paise").notNull().default(0),
  discountPricePaise: integer("discount_price_paise"), imagesJson: text("images_json").notNull().default("[]"),
  lowStockThreshold: real("low_stock_threshold").notNull().default(5),
  gstRate: real("gst_rate").notNull().default(0), active: integer("active", { mode: "boolean" }).notNull().default(true),
  ...timestamps(),
}, (table) => [
  index("products_business_store_idx").on(table.businessId, table.storeId),
  uniqueIndex("products_barcode_idx").on(table.businessId, table.storeId, table.barcode),
]);
export const stockMovements = sqliteTable("stock_movements", {
  id: id(), businessId: text("business_id").notNull().references(() => businesses.id),
  storeId: text("store_id").notNull(), warehouseId: text("warehouse_id").notNull(),
  productId: text("product_id").notNull(), quantity: real("quantity").notNull(),
  movementType: text("movement_type").notNull(), referenceType: text("reference_type"),
  referenceId: text("reference_id"), notes: text("notes"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
}, (table) => [index("stock_movements_scope_idx").on(table.businessId, table.storeId, table.productId, table.createdAt)]);
export const customers = sqliteTable("customers", {
  id: id(), businessId: text("business_id").notNull().references(() => businesses.id),
  storeId: text("store_id").references(() => stores.id), name: text("name").notNull(),
  phone: text("phone"), email: text("email"), gstin: text("gstin"), address: text("address"),
  city: text("city"), state: text("state"), active: integer("active", { mode: "boolean" }).notNull().default(true),
  ...timestamps(),
}, (table) => [index("customers_business_store_idx").on(table.businessId, table.storeId)]);
export const suppliers = sqliteTable("suppliers", {
  id: id(), businessId: text("business_id").notNull().references(() => businesses.id),
  storeId: text("store_id").references(() => stores.id), name: text("name").notNull(),
  phone: text("phone"), email: text("email"), gstin: text("gstin"), address: text("address"),
  city: text("city"), state: text("state"), active: integer("active", { mode: "boolean" }).notNull().default(true),
  ...timestamps(),
}, (table) => [index("suppliers_business_store_idx").on(table.businessId, table.storeId)]);
export const sales = sqliteTable("sales", {
  id: id(), businessId: text("business_id").notNull().references(() => businesses.id),
  storeId: text("store_id").notNull().references(() => stores.id),
  customerId: text("customer_id").references(() => customers.id), saleNumber: text("sale_number").notNull(),
  totalPaise: integer("total_paise").notNull(), status: text("status").notNull().default("draft"),
  transactionDate: integer("transaction_date").notNull(), paidPaise: integer("paid_paise").notNull().default(0),
  paymentStatus: text("payment_status").notNull().default("unpaid"), paymentMethod: text("payment_method"),
  billingAddress: text("billing_address"), deliveryAddress: text("delivery_address"),
  deliveryStatus: text("delivery_status").notNull().default("pending"), notes: text("notes"),
  idempotencyKey: text("idempotency_key"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
}, (table) => [
  uniqueIndex("sales_idempotency_idx").on(table.businessId, table.storeId, table.idempotencyKey),
  index("sales_customer_date_idx").on(table.businessId, table.storeId, table.customerId, table.transactionDate),
]);
export const saleItems = sqliteTable("sale_items", {
  id: id(), businessId: text("business_id").notNull().references(() => businesses.id),
  storeId: text("store_id").notNull().references(() => stores.id),
  saleId: text("sale_id").notNull().references(() => sales.id), productId: text("product_id").notNull(),
  quantity: real("quantity").notNull(), unitPricePaise: integer("unit_price_paise").notNull(),
  gstRate: real("gst_rate").notNull().default(0), totalPaise: integer("total_paise").notNull(),
  discountPaise: integer("discount_paise").notNull().default(0), productName: text("product_name"),
  sku: text("sku"), unit: text("unit"),
});
export const purchases = sqliteTable("purchases", {
  id: id(), businessId: text("business_id").notNull().references(() => businesses.id),
  storeId: text("store_id").notNull().references(() => stores.id),
  supplierId: text("supplier_id").references(() => suppliers.id), purchaseNumber: text("purchase_number").notNull(),
  totalPaise: integer("total_paise").notNull(), status: text("status").notNull().default("draft"),
  transactionDate: integer("transaction_date").notNull(), paidPaise: integer("paid_paise").notNull().default(0),
  paymentStatus: text("payment_status").notNull().default("unpaid"), paymentMethod: text("payment_method"),
  supplierName: text("supplier_name"), supplierPhone: text("supplier_phone"), supplierAddress: text("supplier_address"),
  notes: text("notes"), idempotencyKey: text("idempotency_key"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
}, (table) => [
  uniqueIndex("purchases_idempotency_idx").on(table.businessId, table.storeId, table.idempotencyKey),
  index("purchases_supplier_date_idx").on(table.businessId, table.storeId, table.supplierId, table.transactionDate),
]);
export const purchaseItems = sqliteTable("purchase_items", {
  id: id(), businessId: text("business_id").notNull().references(() => businesses.id),
  storeId: text("store_id").notNull().references(() => stores.id),
  purchaseId: text("purchase_id").notNull().references(() => purchases.id), productId: text("product_id").notNull(),
  quantity: real("quantity").notNull(), unitPricePaise: integer("unit_price_paise").notNull(),
  gstRate: real("gst_rate").notNull().default(0), totalPaise: integer("total_paise").notNull(),
  discountPaise: integer("discount_paise").notNull().default(0), productName: text("product_name"),
  sku: text("sku"), unit: text("unit"),
});
export const invoices = sqliteTable("invoices", {
  id: id(), businessId: text("business_id").notNull().references(() => businesses.id),
  storeId: text("store_id").notNull().references(() => stores.id), customerId: text("customer_id").references(() => customers.id),
  invoiceNumber: text("invoice_number").notNull(), status: text("status").notNull().default("draft"),
  totalPaise: integer("total_paise").notNull(), balancePaise: integer("balance_paise").notNull(),
  invoiceType: text("invoice_type").notNull().default("sales"), saleId: text("sale_id").references(() => sales.id),
  purchaseId: text("purchase_id").references(() => purchases.id), supplierId: text("supplier_id").references(() => suppliers.id),
  invoiceDate: integer("invoice_date").notNull(), paidPaise: integer("paid_paise").notNull().default(0),
  billingAddress: text("billing_address"), deliveryAddress: text("delivery_address"),
  paymentMethod: text("payment_method"), notes: text("notes"),
  ...timestamps(),
}, (table) => [
  uniqueIndex("invoices_business_number_idx").on(table.businessId, table.invoiceNumber),
  index("invoices_scope_idx").on(table.businessId, table.storeId, table.createdAt),
  uniqueIndex("invoices_sale_idx").on(table.businessId, table.storeId, table.saleId),
  uniqueIndex("invoices_purchase_idx").on(table.businessId, table.storeId, table.purchaseId),
  index("invoices_type_date_idx").on(table.businessId, table.storeId, table.invoiceType, table.invoiceDate),
]);
export const transactionPayments = sqliteTable("transaction_payments", {
  id: id(), businessId: text("business_id").notNull().references(() => businesses.id),
  storeId: text("store_id").notNull(), saleId: text("sale_id").references(() => sales.id),
  purchaseId: text("purchase_id").references(() => purchases.id), amountPaise: integer("amount_paise").notNull(),
  paymentMethod: text("payment_method").notNull(), reference: text("reference"), idempotencyKey: text("idempotency_key").notNull(),
  createdBy: text("created_by").references(() => users.id), createdAt: integer("created_at").notNull(),
}, (table) => [
  uniqueIndex("transaction_payments_idempotency_idx").on(table.businessId, table.storeId, table.idempotencyKey),
  index("transaction_payments_sale_idx").on(table.businessId, table.storeId, table.saleId, table.createdAt),
  index("transaction_payments_purchase_idx").on(table.businessId, table.storeId, table.purchaseId, table.createdAt),
]);
export const payments = sqliteTable("payments", {
  id: id(), businessId: text("business_id").notNull().references(() => businesses.id),
  storeId: text("store_id").notNull().references(() => stores.id),
  invoiceId: text("invoice_id").notNull().references(() => invoices.id),
  razorpayOrderId: text("razorpay_order_id").notNull(), razorpayPaymentId: text("razorpay_payment_id"),
  amountPaise: integer("amount_paise").notNull(), status: text("status").notNull().default("created"),
  idempotencyKey: text("idempotency_key").notNull(), ...timestamps(),
}, (table) => [
  uniqueIndex("payments_razorpay_payment_idx").on(table.razorpayPaymentId),
  uniqueIndex("payments_idempotency_idx").on(table.businessId, table.idempotencyKey),
  index("payments_scope_idx").on(table.businessId, table.storeId, table.invoiceId),
]);
export const journalEntries = sqliteTable("journal_entries", {
  id: id(), businessId: text("business_id").notNull().references(() => businesses.id),
  storeId: text("store_id").notNull().references(() => stores.id), referenceType: text("reference_type").notNull(),
  referenceId: text("reference_id").notNull(), postedAt: integer("posted_at", { mode: "timestamp" }).notNull(),
  ...timestamps(),
}, (table) => [
  uniqueIndex("journal_reference_idx").on(table.businessId, table.referenceType, table.referenceId),
  index("journal_scope_idx").on(table.businessId, table.storeId, table.postedAt),
]);
export const journalLines = sqliteTable("journal_lines", {
  id: id(), businessId: text("business_id").notNull().references(() => businesses.id),
  storeId: text("store_id").notNull().references(() => stores.id),
  journalEntryId: text("journal_entry_id").notNull().references(() => journalEntries.id),
  accountId: text("account_id").notNull(), debitPaise: integer("debit_paise").notNull().default(0),
  creditPaise: integer("credit_paise").notNull().default(0),
}, (table) => [index("journal_lines_entry_idx").on(table.businessId, table.journalEntryId)]);
export const paymentWebhookEvents = sqliteTable("payment_webhook_events", {
  id: id(), eventId: text("event_id").notNull(), eventType: text("event_type").notNull(),
  payload: text("payload").notNull(), processedAt: integer("processed_at", { mode: "timestamp" }),
  receivedAt: integer("received_at", { mode: "timestamp" }).notNull().$defaultFn(() => new Date()),
}, (table) => [uniqueIndex("webhook_event_id_idx").on(table.eventId)]);
