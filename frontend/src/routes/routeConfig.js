export const publicRoutes = [
  { path: "/", page: "Home" },
  { path: "/features", page: "Public Features" },
  { path: "/solutions", page: "Public Solutions" },
  { path: "/pricing", page: "Public Pricing" },
  { path: "/about", page: "Public About" },
  { path: "/contact", page: "Public Contact" },
];

export const authRoutes = [
  { path: "/login", page: "Sign in", public: true },
  { path: "/register", page: "Register", public: true },
  { path: "/forgot-password", page: "Forgot Password", public: true },
  { path: "/reset-password", page: "Reset Password", public: true },
  { path: "/verify-email", page: "Verify Email", public: true },
  { path: "/two-factor", page: "Sign in", public: true },
  { path: "/profile", page: "Dashboard", protected: true },
];

export const protectedRoutes = [
  { pattern: /^\/dashboard(?:\/.*)?$/, page: "Dashboard", path: "/dashboard" },
  { pattern: /^\/sales(?:\/.*)?$/, page: "Sales", path: "/sales" },
  { pattern: /^\/purchase(?:\/.*)?$/, page: "Purchase", path: "/purchase" },
  { pattern: /^\/pos(?:\/.*)?$/, page: "POS (Billing)", path: "/pos" },
  { pattern: /^\/products(?:\/.*)?$/, page: "Inventory", path: "/products" },
  { pattern: /^\/inventory(?:\/.*)?$/, page: "Inventory", path: "/inventory" },
  { pattern: /^\/customers(?:\/.*)?$/, page: "Customers", path: "/customers" },
  { pattern: /^\/suppliers(?:\/.*)?$/, page: "Suppliers", path: "/suppliers" },
  { pattern: /^\/accounting(?:\/.*)?$/, page: "Accounts", path: "/accounting" },
  { pattern: /^\/gst(?:\/.*)?$/, page: "GST & Reports", path: "/gst" },
  { pattern: /^\/invoices(?:\/.*)?$/, page: "Invoices", path: "/invoices" },
  { pattern: /^\/payments(?:\/.*)?$/, page: "Payments", path: "/payments" },
  { pattern: /^\/expenses(?:\/.*)?$/, page: "Expenses", path: "/expenses" },
  { pattern: /^\/categories(?:\/.*)?$/, page: "Categories", path: "/categories" },
  { pattern: /^\/users(?:\/.*)?$/, page: "Users", path: "/users" },
  { pattern: /^\/ecommerce(?:\/.*)?$/, page: "Ecommerce", path: "/ecommerce" },
  { pattern: /^\/employees(?:\/.*)?$/, page: "Employees", path: "/employees" },
  { pattern: /^\/reports(?:\/.*)?$/, page: "GST & Reports", path: "/reports" },
  { pattern: /^\/business(?:\/.*)?$/, page: "Settings", path: "/business/profile" },
  { pattern: /^\/roles(?:\/.*)?$/, page: "Users", path: "/roles" },
  { pattern: /^\/permissions(?:\/.*)?$/, page: "Users", path: "/permissions" },
  { pattern: /^\/notifications(?:\/.*)?$/, page: "Dashboard", path: "/notifications" },
  { pattern: /^\/subscriptions(?:\/.*)?$/, page: "Settings", path: "/subscriptions" },
  { pattern: /^\/backup(?:\/.*)?$/, page: "Dashboard", path: "/backup" },
  { pattern: /^\/settings(?:\/.*)?$/, page: "Settings", path: "/settings" },
  { pattern: /^\/help$/, page: "Dashboard", path: "/help" },
];

export function resolveAppRoute(pathname) {
  const publicRoute = publicRoutes.find((route) => route.path === pathname);
  if (publicRoute) return { ...publicRoute, protected: false };

  const authRoute = authRoutes.find((route) => route.path === pathname);
  if (authRoute) return { ...authRoute, protected: Boolean(authRoute.protected) };

  if (pathname === "/accounting/trial-balance") {
    return { path: pathname, page: "Trial Balance", protected: true };
  }

  if (pathname === "/logout") return { path: "/logout", page: "Sign out", protected: false };
  if (pathname === "/resend-verification") return { path: "/resend-verification", page: "Resend Verification", public: true };

  const protectedRoute = protectedRoutes.find((route) => route.pattern.test(pathname));
  if (protectedRoute) return { ...protectedRoute, protected: true };
  return { path: pathname, page: "Not Found", protected: false };
}

export const routeCatalog = {
  public: [
    "/", "/features", "/solutions", "/pricing", "/about", "/contact",
  ],
  auth: [
    "/login", "/register", "/forgot-password", "/reset-password",
    "/verify-email", "/two-factor", "/profile",
  ],
  dashboard: [
    "/dashboard", "/dashboard/sales-overview", "/dashboard/recent-bills",
    "/dashboard/inventory-summary", "/dashboard/accounting-overview",
    "/dashboard/gst-summary", "/dashboard/quick-pos", "/dashboard/notifications",
  ],
  sales: [
    "/sales", "/sales/create", "/sales/history", "/sales/:id", "/sales/:id/edit",
    "/sales/returns", "/sales/quotations", "/sales/quotations/create",
    "/sales/cancellations", "/sales/payments", "/sales/outstanding",
  ],
  purchase: [
    "/purchase", "/purchase/create", "/purchase/history", "/purchase/:id",
    "/purchase/:id/edit", "/purchase/orders", "/purchase/returns",
    "/purchase/suppliers", "/purchase/payments",
  ],
  pos: [
    "/pos", "/pos/billing", "/pos/checkout", "/pos/hold-bills",
    "/pos/transactions", "/pos/returns", "/pos/payment", "/pos/receipt/:id", "/pos/settings",
  ],
  products: [
    "/products", "/products/create", "/products/:id", "/products/:id/edit",
    "/products/import", "/products/export", "/products/barcodes", "/products/units",
    "/products/brands", "/categories",
  ],
  inventory: [
    "/inventory", "/inventory/stock", "/inventory/low-stock", "/inventory/out-of-stock",
    "/inventory/adjustment", "/inventory/transfer", "/inventory/warehouses",
    "/inventory/movements", "/inventory/expiry",
  ],
  customers: [
    "/customers", "/customers/create", "/customers/:id", "/customers/:id/ledger",
    "/customers/:id/payments", "/customers/outstanding",
  ],
  suppliers: [
    "/suppliers", "/suppliers/create", "/suppliers/:id", "/suppliers/:id/ledger",
    "/suppliers/:id/payments", "/suppliers/outstanding",
  ],
  accounting: [
    "/accounting", "/accounting/chart-of-accounts", "/accounting/groups",
    "/accounting/ledgers", "/accounting/ledgers/create", "/accounting/journal",
    "/accounting/vouchers", "/accounting/payment", "/accounting/receipt",
    "/accounting/contra", "/accounting/sales-voucher", "/accounting/purchase-voucher",
    "/accounting/debit-note", "/accounting/credit-note", "/accounting/day-book",
    "/accounting/cash-book", "/accounting/bank-book", "/accounting/trial-balance",
    "/accounting/profit-loss", "/accounting/balance-sheet", "/accounting/cash-flow",
    "/accounting/outstanding",
  ],
  gst: [
    "/gst", "/gst/settings", "/gst/tax-rates", "/gst/hsn-codes", "/gst/invoices",
    "/gst/input-tax", "/gst/output-tax", "/gst/gstr1", "/gst/gstr3b", "/gst/summary",
  ],
  invoices: [
    "/invoices", "/invoices/create", "/invoices/:id", "/invoices/:id/print",
    "/invoices/:id/download",
  ],
  payments: [
    "/payments", "/payments/razorpay", "/payments/upi", "/payments/qr",
    "/payments/transactions", "/payments/refunds", "/payments/reconciliation",
  ],
  ecommerce: [
    "/ecommerce", "/ecommerce/store-settings", "/ecommerce/products",
    "/ecommerce/orders", "/ecommerce/orders/:id", "/ecommerce/customers",
    "/ecommerce/coupons", "/ecommerce/shipping", "/ecommerce/returns", "/ecommerce/reviews",
  ],
  expenses: ["/expenses", "/expenses/create", "/expenses/categories"],
  employees: ["/employees", "/employees/create", "/employees/:id", "/employees/payroll"],
  reports: [
    "/reports", "/reports/sales", "/reports/purchase", "/reports/profit",
    "/reports/expenses", "/reports/stock", "/reports/gst", "/reports/customers",
    "/reports/suppliers", "/reports/financial",
  ],
  administration: [
    "/business/profile", "/business/stores", "/business/stores/create",
    "/business/stores/:id", "/business/branches", "/business/financial-year",
    "/users", "/roles", "/permissions", "/notifications", "/subscriptions", "/backup",
  ],
  settings: [
    "/settings", "/settings/business", "/settings/store", "/settings/invoice",
    "/settings/tax", "/settings/payment", "/settings/notifications", "/settings/security",
  ],
};
