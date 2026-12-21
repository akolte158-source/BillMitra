import { useEffect, useState } from "react";
import { resolveAppRoute } from "./routeConfig.js";
import { apiFetch, API_BASE } from "../services/api.js";
import { formatRupees } from "../utils/format.js";
import { BusinessModule } from "../components/common/BusinessModule.jsx";
import PublicLayout from "../components/layout/PublicLayout.jsx";
import HomePage from "../pages/public/HomePage.jsx";
import FeaturesPage from "../pages/public/FeaturesPage.jsx";
import SolutionsPage from "../pages/public/SolutionsPage.jsx";
import PricingPage from "../pages/public/PricingPage.jsx";
import AboutUsPage from "../pages/public/AboutUsPage.jsx";
import ContactPage from "../pages/public/ContactPage.jsx";
import DashboardPage from "../pages/dashboard/DashboardPage.jsx";
import AuthPage from "../pages/auth/AuthPage.jsx";
import POSPage from "../pages/pos/POSPage.jsx";
import InventoryPage from "../pages/inventory/InventoryPage.jsx";
import ReportsPage from "../pages/reports/ReportsPage.jsx";
import TrialBalancePage from "../pages/accounting/TrialBalancePage.jsx";
import ProductDialogs from "../components/inventory/ProductDialogs.jsx";
import RecordCreateModal from "../components/forms/RecordCreateModal.jsx";
import useInventory from "../hooks/useInventory.js";
import usePos from "../hooks/usePos.js";
import Sidebar from "../components/layout/Sidebar.jsx";
import Navbar from "../components/layout/Navbar.jsx";
import NotFound from "./NotFound.jsx";
const pages = [
    ["⌂", "Dashboard"], ["▤", "Sales"], ["▣", "Purchase"], ["◇", "Inventory"],
    ["▧", "GST & Reports"], ["▦", "Accounts"], ["▣", "POS (Billing)"],
    ["♙", "Customers"], ["♧", "Suppliers"], ["▤", "Categories"],
    ["₹", "Expenses"], ["▥", "Invoices"], ["▥", "Payments"], ["♙", "Users"],
];
export default function AppRoutes() {
    const [activePage, setActivePage] = useState(() => {
        const route = resolveAppRoute(window.location.pathname);
        if (route.protected && !localStorage.getItem("kolte_authenticated"))
            return "Sign in";
        return route.page;
    });
    const [dashboard, setDashboard] = useState(null);
    const [records, setRecords] = useState([]);
    const [error, setError] = useState("");
    const [toast, setToast] = useState("");
    const [showModal, setShowModal] = useState(false);
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
    const [setupRequired, setSetupRequired] = useState(false);
    const [search, setSearch] = useState("");
    const [period, setPeriod] = useState("This Month");
    const [reportRecords, setReportRecords] = useState([]);
    const [activeReport, setActiveReport] = useState("");
    const [businessSettings, setBusinessSettings] = useState({ name: "", gstin: "" });
    const [busy, setBusy] = useState(false);
    const [signingOut, setSigningOut] = useState(false);
    const [logoutWarning, setLogoutWarning] = useState("");
    const [authMessage, setAuthMessage] = useState("");
    const token = localStorage.getItem("kolte_authenticated");
    const isAuthPage = ["Sign in", "Sign out", "Register", "Forgot Password", "Reset Password", "Verify Email", "Resend Verification"].includes(activePage);
    const isPublicHome = ["Home", "Public Features", "Public Solutions", "Public Pricing", "Public About", "Public Contact", "Not Found"].includes(activePage);
    const openSignIn = () => {
        setError("");
        setAuthMessage("");
        setActivePage("Sign in");
        setShowModal(false);
        if (window.location.pathname !== "/login") {
            window.history.pushState({ authPage: "login" }, "", "/login");
        }
    };
    const openAuthPage = (page) => {
        setError("");
        setAuthMessage("");
        setActivePage(page);
        setShowModal(false);
        const path = page === "Register" ? "/register" : page === "Forgot Password" ? "/forgot-password" : page === "Reset Password" ? "/reset-password" : "/resend-verification";
        window.history.pushState({ authPage: page }, "", path);
    };
    const returnToSignIn = () => {
        localStorage.removeItem("kolte_authenticated");
        setDashboard(null);
        setRecords([]);
        setProductOptions([]);
        setReportRecords([]);
        setActiveReport("");
        setBusinessSettings({ name: "", gstin: "" });
        setPosProduct("");
        setPosQuantity(1);
        setError("");
        setActivePage("Sign in");
        window.history.replaceState({ authPage: "login" }, "", "/login");
    };
    const entityForPage = {
        Sales: "transactions/sales", Purchase: "transactions/purchases", Inventory: "products",
        Accounts: "accounts", Customers: "contacts/customers", Suppliers: "contacts/suppliers", Users: "users",
        Categories: "categories", Expenses: "expenses", Invoices: "transactions/invoices",
        Payments: "transactions/payments",
    };
    const loadRecords = async (page) => {
        const entity = entityForPage[page];
        if (!entity || !token) {
            setRecords([]);
            return;
        }
        const response = await apiFetch(`${API_BASE}/${entity}`);
        const body = await response.json();
        if (!response.ok)
            throw new Error(body.error ?? `Could not load ${page}.`);
        setRecords(body.records ?? []);
    };
    useEffect(() => {
        apiFetch(`${API_BASE}/auth/setup-status`)
            .then(async (response) => {
            if (!response.ok)
                throw new Error("Could not check the initial setup status.");
            const result = await response.json();
            setSetupRequired(result.setupRequired);
        })
            .catch((cause) => setError(cause instanceof Error ? cause.message : "Could not check setup status."));
    }, []);
    useEffect(() => {
        if (activePage !== "Verify Email")
            return;
        const verificationToken = new URLSearchParams(window.location.search).get("token");
        if (!verificationToken) {
            setError("Email verification link is missing its token.");
            return;
        }
        apiFetch(`${API_BASE}/auth/verify-email`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ token: verificationToken }),
        }).then(async (response) => {
            const body = await response.json();
            if (!response.ok)
                throw new Error(body.error ?? "Email verification failed.");
            setAuthMessage(body.message ?? "Email verified.");
            setActivePage("Sign in");
            window.history.replaceState({ authPage: "login" }, "", "/login");
        }).catch((cause) => setError(cause instanceof Error ? cause.message : "Email verification failed."));
    }, [activePage]);
    const loadDashboard = async () => {
        if (!token)
            return;
        const response = await apiFetch(`${API_BASE}/dashboard`);
        const body = await response.json();
        if (!response.ok)
            throw new Error(body.error ?? "Dashboard data could not be loaded.");
        setDashboard(body);
    };
    const {
        productOptions,
        setProductOptions,
        posProduct,
        setPosProduct,
        posQuantity,
        setPosQuantity,
        scannerOpen,
        videoRef,
        stopBarcodeScanner,
        startBarcodeScanner,
        checkout,
    } = usePos({ activePage, token, openSignIn, setError, setToast, setBusy, loadDashboard });
    useEffect(() => {
        if (!token)
            return;
        loadDashboard().catch((cause) => setError(cause instanceof Error ? cause.message : "Dashboard data could not be loaded."));
    }, [token]);
    useEffect(() => {
        setError("");
        setSearch("");
        if (activePage !== "Dashboard" && activePage !== "POS (Billing)" &&
            !["Sales", "Purchase", "Invoices", "Customers", "Suppliers", "Users", "Payments"].includes(activePage)) {
            loadRecords(activePage).catch((cause) => setError(cause instanceof Error ? cause.message : "Could not load module."));
        }
    }, [activePage]);
    useEffect(() => {
        if (!token)
            return;
        apiFetch(`${API_BASE}/business/profile`)
            .then(async (response) => {
            const result = await response.json();
            if (!response.ok)
                throw new Error(result.error ?? "Could not load business profile.");
            setBusinessSettings({ name: result.business?.name ?? "", gstin: result.business?.gstin ?? "" });
        })
            .catch((cause) => setError(cause instanceof Error ? cause.message : "Could not load business profile."));
    }, [token]);
    useEffect(() => {
        if (!toast)
            return;
        const timeout = window.setTimeout(() => setToast(""), 2600);
        return () => window.clearTimeout(timeout);
    }, [toast]);
    useEffect(() => {
        const handlePopState = () => {
            const route = resolveAppRoute(window.location.pathname);
            if (!route.protected || localStorage.getItem("kolte_authenticated")) {
                setActivePage(route.page);
                return;
            }
            if (!localStorage.getItem("kolte_authenticated"))
                returnToSignIn();
        };
        const handlePageShow = (event) => {
            if (event.persisted && !localStorage.getItem("kolte_authenticated"))
                handlePopState();
        };
        const handleStorage = (event) => {
            if (event.key === "kolte_authenticated" && event.newValue === null)
                returnToSignIn();
        };
        window.addEventListener("popstate", handlePopState);
        window.addEventListener("pageshow", handlePageShow);
        window.addEventListener("storage", handleStorage);
        return () => {
            window.removeEventListener("popstate", handlePopState);
            window.removeEventListener("pageshow", handlePageShow);
            window.removeEventListener("storage", handleStorage);
        };
    }, []);
    useEffect(() => {
        if (!token)
            return;
        apiFetch(`${API_BASE}/auth/session`)
            .then((response) => {
            if (response.status === 401) {
                returnToSignIn();
                return;
            }
            if (!response.ok)
                throw new Error("Could not verify the current session.");
        })
            .catch((cause) => setError(cause instanceof Error ? cause.message : "Could not verify the current session."));
    }, [token]);
    const login = async (event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        setError("");
        setAuthMessage("");
        const password = String(form.get("password") ?? "");
        if (["Register", "Reset Password"].includes(activePage) && password !== String(form.get("confirmPassword") ?? "")) {
            setError("Passwords do not match.");
            return;
        }
        setBusy(true);
        const requestController = new AbortController();
        const requestTimeout = window.setTimeout(() => requestController.abort(), 20_000);
        try {
            const authPath = activePage === "Register" ? "/auth/register"
                : activePage === "Forgot Password" ? "/auth/forgot-password"
                    : activePage === "Resend Verification" ? "/auth/resend-verification"
                        : activePage === "Reset Password" ? "/auth/reset-password"
                            : setupRequired ? "/auth/setup" : "/auth/login";
            const payload = activePage === "Register"
                ? { fullName: form.get("fullName"), email: form.get("email"), password }
                : activePage === "Forgot Password"
                    ? { email: form.get("email") }
                    : activePage === "Resend Verification"
                        ? { email: form.get("email") }
                        : activePage === "Reset Password"
                            ? { token: new URLSearchParams(window.location.search).get("token"), password }
                            : setupRequired
                                ? { businessName: form.get("businessName"), storeName: form.get("storeName"), name: form.get("name"), email: form.get("email"), password }
                                : { email: form.get("email"), password, rememberMe: form.get("rememberMe") === "on" };
            const response = await apiFetch(`${API_BASE}${authPath}`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload),
                signal: requestController.signal,
            });
            const body = await response.json();
            if (activePage === "Register" && response.ok && body.registered) {
                setSetupRequired(false);
                setAuthMessage(body.message ?? "Account created. You can now sign in.");
                setActivePage("Sign in");
                window.history.replaceState({ authPage: "login" }, "", "/login");
                return;
            }
            if (activePage === "Forgot Password" && response.ok) {
                setAuthMessage(body.message ?? "If your verified account exists, reset instructions have been sent.");
                return;
            }
            if (activePage === "Resend Verification" && response.ok) {
                setAuthMessage(body.message ?? "If an unverified account exists, a verification link has been sent.");
                return;
            }
            if (activePage === "Reset Password" && response.ok) {
                setAuthMessage(body.message ?? "Password changed. Sign in with your new password.");
                setActivePage("Sign in");
                window.history.replaceState({ authPage: "login" }, "", "/login");
                return;
            }
            if (!response.ok || !body.authenticated) {
                setError(body.error ?? "Sign in failed.");
                return;
            }
            localStorage.setItem("kolte_authenticated", "1");
            setSetupRequired(false);
            setToast(setupRequired ? "Business workspace created" : "Signed in successfully");
            window.history.replaceState(null, "", "/dashboard");
            window.location.reload();
        }
        catch (cause) {
            setError(requestController.signal.aborted
                ? "The server took too long to respond. Check your connection and try again."
                : cause instanceof Error ? cause.message : "Sign in failed. Check your connection and try again.");
        }
        finally {
            window.clearTimeout(requestTimeout);
            setBusy(false);
        }
    };
    const saveRecord = async (event) => {
        event.preventDefault();
        if (!token) {
            openSignIn();
            return;
        }
        const form = new FormData(event.currentTarget);
        const entity = entityForPage[activePage];
        if (!entity)
            return;
        const fields = Object.fromEntries(form.entries());
        const payload = { ...fields };
        if (entity === "sales" || entity === "purchases") {
            payload.items = [{ productId: fields.productId, quantity: Number(fields.quantity ?? 1) }];
            delete payload.productId;
            delete payload.quantity;
        }
        const response = await apiFetch(`${API_BASE}/${entity}`, {
            method: "POST", headers: {
                "Content-Type": "application/json",
                ...(entity === "sales" || entity === "purchases" ? { "Idempotency-Key": crypto.randomUUID() } : {}),
            },
            body: JSON.stringify(payload),
        });
        const body = await response.json();
        if (!response.ok) {
            setError(body.error ?? "Could not save record.");
            return;
        }
        setShowModal(false);
        setToast("Record saved");
        await loadRecords(activePage);
        await loadDashboard();
    };
    const runReport = async (report) => {
        if (!token) {
            openSignIn();
            return;
        }
        setError("");
        const response = await apiFetch(`${API_BASE}/reports/${report}`);
        const body = await response.json();
        if (!response.ok) {
            setError(body.error ?? "Report could not be generated.");
            return;
        }
        setActiveReport(report);
        setReportRecords(body.records ?? []);
    };
    const downloadReport = () => {
        if (!reportRecords.length) {
            setError("There is no report data to download yet.");
            return;
        }
        const columns = [...new Set(reportRecords.flatMap((row) => Object.keys(row)))];
        const csv = [columns.join(","), ...reportRecords.map((row) => columns.map((column) => `"${String(row[column] ?? "").replace(/"/g, '""')}"`).join(","))].join("\r\n");
        const link = document.createElement("a");
        link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
        link.download = `${activeReport}.csv`;
        link.click();
        URL.revokeObjectURL(link.href);
    };
    const logout = async () => {
        if (signingOut)
            return;
        setSigningOut(true);
        const activeToken = localStorage.getItem("kolte_authenticated");
        localStorage.removeItem("kolte_authenticated");
        setDashboard(null);
        setRecords([]);
        setProductOptions([]);
        setReportRecords([]);
        setActiveReport("");
        setBusinessSettings({ name: "", gstin: "" });
        setPosProduct("");
        setPosQuantity(1);
        setLogoutWarning("");
        setError("");
        setActivePage("Sign out");
        setToast("");
        window.history.replaceState({ authPage: "logout" }, "", "/logout");
        if (!activeToken) {
            setSigningOut(false);
            return;
        }
        try {
            const response = await apiFetch(`${API_BASE}/auth/logout`, {
                method: "POST",
            });
            if (!response.ok && response.status !== 401) {
                setLogoutWarning("This device was signed out, but the server could not confirm session revocation.");
            }
        }
        catch {
            setLogoutWarning("This device was signed out, but the server could not be reached to revoke the session.");
        }
        finally {
            setSigningOut(false);
        }
    };
    const navigate = (page) => {
        if (["Dashboard", "Sales", "Purchase", "Inventory", "GST & Reports", "Accounts", "Trial Balance", "POS (Billing)", "Customers", "Suppliers", "Categories", "Expenses", "Invoices", "Payments", "Users"].includes(page) && !token) {
            openSignIn();
            return;
        }
        setActivePage(page);
        setShowModal(false);
        setProductDialog(null);
        setMobileMenuOpen(false);
        const pagePaths = {
            Dashboard: "/dashboard",
            Sales: "/sales",
            Purchase: "/purchase",
            Inventory: "/inventory",
            "GST & Reports": "/gst",
            Accounts: "/accounting",
            "Trial Balance": "/accounting/trial-balance",
            "POS (Billing)": "/pos",
            Customers: "/customers",
            Suppliers: "/suppliers",
            Categories: "/categories",
            Expenses: "/expenses",
            Invoices: "/invoices",
            Payments: "/payments",
            Users: "/users",
            Home: "/",
        };
        const path = pagePaths[page] ?? "";
        if (path && window.location.pathname !== path)
            window.history.pushState(null, "", path);
    };
    const {
        productDialog,
        setProductDialog,
        productImageKeys,
        setProductImageKeys,
        productImageFiles,
        setProductImageFiles,
        productCategories,
        productHistory,
        productCategoryFilter,
        setProductCategoryFilter,
        productSort,
        setProductSort,
        openProductForm,
        openProductHistory,
        saveProduct,
        saveStockAdjustment,
        deleteProduct,
    } = useInventory({
        activePage,
        token,
        openSignIn,
        navigate,
        setError,
        setToast,
        setBusy,
        loadRecords,
        loadDashboard,
    });
    const openCreate = async () => {
        if (!token) {
            openSignIn();
            return;
        }
        if (activePage === "Sales" || activePage === "Purchase") {
            try {
                const response = await apiFetch(`${API_BASE}/products`);
                const body = await response.json();
                if (!response.ok)
                    throw new Error(body.error ?? "Could not load products.");
                setProductOptions(body.records ?? []);
            }
            catch (cause) {
                setError(cause instanceof Error ? cause.message : "Could not load products.");
                return;
            }
        }
        setShowModal(true);
    };
    const stats = [
        { label: "Total Sales", value: dashboard ? formatRupees(dashboard.salesTotal) : "—", color: "blue", icon: "🛒" },
        { label: "Total Purchase", value: dashboard ? formatRupees(dashboard.purchasesTotal) : "—", color: "green", icon: "▣" },
        { label: "Customers", value: dashboard?.customersCount.toLocaleString("en-IN") ?? "—", color: "orange", icon: "♟" },
        { label: "Suppliers", value: dashboard?.suppliersCount.toLocaleString("en-IN") ?? "—", color: "purple", icon: "♧" },
        { label: "Paid Amount", value: dashboard ? formatRupees(dashboard.paidTotal) : "—", color: "green", icon: "✓" },
        { label: "Pending Payments", value: dashboard ? formatRupees(dashboard.pendingTotal) : "—", color: "orange", icon: "◷" },
    ];
    const visibleRecords = records.filter((record) => JSON.stringify(record).toLowerCase().includes(search.toLowerCase()));
    const moduleName = activePage === "Purchase" ? "Purchase" : activePage;
    if (isPublicHome) {
        const pageByName = {
            Home: ["/", HomePage],
            "Public Features": ["/features", FeaturesPage],
            "Public Solutions": ["/solutions", SolutionsPage],
            "Public Pricing": ["/pricing", PricingPage],
            "Public About": ["/about", AboutUsPage],
            "Public Contact": ["/contact", ContactPage],
            "Not Found": ["/404", NotFound],
        };
        const [publicPath, PublicPage] = pageByName[activePage] ?? pageByName.Home;
        const publicPageProps = {
            onLogin: openSignIn,
            onDashboard: () => navigate("Dashboard"),
            onHome: () => navigate("Home"),
            authenticated: Boolean(token),
        };
        return (
            <PublicLayout page={publicPath} authenticated={Boolean(token)} onLogin={openSignIn} onDashboard={() => navigate("Dashboard")}>
                <PublicPage {...publicPageProps} />
            </PublicLayout>
        );
    }
    return (<div className={`app-shell${isAuthPage ? " auth-shell" : ""}`}>
      {mobileMenuOpen && <button className="mobile-nav-backdrop" aria-label="Close navigation menu" onClick={() => setMobileMenuOpen(false)}/>}
      {!isAuthPage && <Sidebar activePage={activePage} open={mobileMenuOpen} items={pages} onNavigate={navigate} onClose={() => setMobileMenuOpen(false)} />}
      <main className="main">
        {!isAuthPage && <Navbar
          businessName={businessSettings.name}
          search={search}
          onSearch={setSearch}
          onMenu={() => setMobileMenuOpen((open) => !open)}
          onLogout={logout}
          signingOut={signingOut}
          token={Boolean(token)}
          onLogin={openSignIn}
          onStoreClick={() => navigate("Invoices")}
          menuOpen={mobileMenuOpen}
        />}
        <section className="content">
          {toast && <div className="toast">{toast}</div>}
          {error && activePage !== "Sign in" && <div className="notice" role="status">{error}</div>}
          {activePage === "Sign in" || activePage === "Register" || activePage === "Forgot Password" || activePage === "Resend Verification" || activePage === "Reset Password" || activePage === "Verify Email" ? (
            <AuthPage
              activePage={activePage}
              setupRequired={setupRequired}
              authMessage={authMessage}
              error={error}
              busy={busy}
              onSubmit={login}
              onOpenAuthPage={openAuthPage}
              onOpenSignIn={openSignIn}
            />
          ) : activePage === "Sign out" ? (<section className="panel signed-out-page">
              <span className="signed-out-icon">{signingOut ? "…" : "✓"}</span>
              <h1>{signingOut ? "Revoking your session…" : logoutWarning ? "Signed out on this device" : "Signed out successfully"}</h1>
              <p>{signingOut ? "Your sign-in state has been cleared. Please wait while we revoke the server session." : logoutWarning ? "Your local sign-in state was cleared. Review the session warning below." : "Your session has ended and this device no longer has access to your business workspace."}</p>
              {logoutWarning && <div className="notice" role="status">{logoutWarning}</div>}
              <button className="primary" disabled={signingOut} onClick={openSignIn}>Continue to sign in</button>
            </section>) : activePage === "Dashboard" ? (
              <DashboardPage
                dashboard={dashboard}
                authenticated={Boolean(token)}
                stats={stats}
                period={period}
                setPeriod={setPeriod}
                formatRupees={formatRupees}
                onAddProduct={() => openProductForm()}
                onRefresh={() => loadDashboard().catch((cause) => setError(cause instanceof Error ? cause.message : "Refresh failed."))}
                onNavigate={navigate}
              />
            ) : activePage === "POS (Billing)" ? (
              <POSPage
                token={Boolean(token)}
                productOptions={productOptions}
                posProduct={posProduct}
                setPosProduct={setPosProduct}
                posQuantity={posQuantity}
                setPosQuantity={setPosQuantity}
                scannerOpen={scannerOpen}
                videoRef={videoRef}
                onToggleScanner={() => scannerOpen ? stopBarcodeScanner() : void startBarcodeScanner()}
                onCheckout={checkout}
                busy={busy}
                formatRupees={formatRupees}
              />
            ) : activePage === "Inventory" ? (
              <InventoryPage
                records={records}
                token={Boolean(token)}
                search={search}
                setSearch={setSearch}
                productCategories={productCategories}
                productCategoryFilter={productCategoryFilter}
                setProductCategoryFilter={setProductCategoryFilter}
                productSort={productSort}
                setProductSort={setProductSort}
                onAddProduct={() => openProductForm()}
                onEditProduct={openProductForm}
                onAdjustStock={(product) => setProductDialog({ kind: "stock", product })}
                onViewHistory={(product) => void openProductHistory(product)}
                onDeleteProduct={(product) => void deleteProduct(product)}
                formatRupees={formatRupees}
              />
            ) : activePage === "Trial Balance" ? (
              <TrialBalancePage formatRupees={formatRupees} onBack={() => navigate("Accounts")} />
            ) : activePage === "GST & Reports" ? (
              <ReportsPage
                activeReport={activeReport}
                reportRecords={reportRecords}
                onRunReport={runReport}
                onDownload={downloadReport}
                formatRupees={formatRupees}
              />
            ) : ["Sales", "Purchase", "Invoices", "Customers", "Suppliers", "Users", "Payments"].includes(activePage) ? (<BusinessModule page={activePage} token={Boolean(token)} search={search} onToast={setToast} onBusinessName={(name) => setBusinessSettings((current) => ({ ...current, name }))}/>) : (<><div className="heading"><div><h1>{moduleName}</h1><p>Manage {moduleName.toLowerCase()} records</p></div>{activePage === "Accounts" && <button className="primary" onClick={() => navigate("Trial Balance")}>Open Trial Balance</button>}{entityForPage[activePage] && !["Invoices", "Payments"].includes(activePage) && <button className="primary" onClick={openCreate}>+ Add {moduleName === "Purchase" ? "Purchase" : moduleName.replace(/s$/, "")}</button>}</div>
              <section className="data-panel"><table><thead><tr>{visibleRecords[0] ? Object.keys(visibleRecords[0]).slice(0, 6).map((key) => <th key={key}>{key.replace(/([A-Z])/g, " $1")}</th>) : <><th>Name / Reference</th><th>Status</th><th>Created</th></>}</tr></thead><tbody>{visibleRecords.length ? visibleRecords.map((record, index) => <tr key={String(record.id ?? index)}>{Object.entries(record).slice(0, 6).map(([key, value]) => <td key={key}>{typeof value === "number" && key.toLowerCase().includes("paise") ? formatRupees(value) : String(value ?? "—")}</td>)}</tr>) : <tr><td colSpan={6} className="empty-table">{token ? `No ${moduleName.toLowerCase()} records found.` : "Sign in to view live records."}</td></tr>}</tbody></table></section></>)}
        </section>
        {!isAuthPage && <footer>BillMitra <span>Secure business operations · Cloudflare Workers + D1</span></footer>}
      </main>
      {showModal && <RecordCreateModal
        page={activePage}
        moduleName={moduleName}
        productOptions={productOptions}
        formatRupees={formatRupees}
        onClose={() => setShowModal(false)}
        onSubmit={saveRecord}
      />}
        <ProductDialogs
          dialog={productDialog}
          onClose={() => setProductDialog(null)}
          onCancel={() => {
            setProductDialog(null);
            setProductImageKeys([]);
            setProductImageFiles([]);
          }}
          categories={productCategories}
          imageKeys={productImageKeys}
          setImageKeys={setProductImageKeys}
          imageFiles={productImageFiles}
          setImageFiles={setProductImageFiles}
          history={productHistory}
          error={error}
          busy={busy}
          onSaveProduct={saveProduct}
          onSaveStockAdjustment={saveStockAdjustment}
        />
    </div>);
}
