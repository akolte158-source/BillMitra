import { FormEvent, useEffect, useRef, useState } from "react";

const API_BASE = (import.meta.env.VITE_API_BASE_URL || "/api").replace(/\/+$/, "");
const apiFetch = (url: string, init: RequestInit = {}) => fetch(url, { ...init, credentials: "include" });

type Dashboard = {
  salesTotal: number;
  purchasesTotal: number;
  customersCount: number;
  suppliersCount: number;
  productsCount: number;
  paidTotal: number;
  pendingTotal: number;
  stockQuantity: number;
  productStats: {
    total: number;
    active: number;
    lowStock: number;
    outOfStock: number;
    inventoryValuePaise: number;
  };
  recentInvoices: Array<{ id: string; invoiceNumber: string; totalPaise: number; status: string; invoiceType: string }>;
  recentSales: Array<Record<string, unknown>>;
  recentPurchases: Array<Record<string, unknown>>;
};

type ProductDialog =
  | { kind: "form"; product: Record<string, unknown> | null }
  | { kind: "stock"; product: Record<string, unknown> }
  | { kind: "history"; product: Record<string, unknown> };

const pages = [
  ["⌂", "Dashboard"], ["▤", "Sales"], ["▣", "Purchase"], ["◇", "Inventory"],
  ["▧", "GST & Reports"], ["▦", "Accounts"], ["▣", "POS (Billing)"],
  ["♙", "Customers"], ["♧", "Suppliers"], ["▤", "Categories"],
  ["₹", "Expenses"], ["▥", "Invoices"], ["▥", "Payments"], ["♙", "Users"],
];

const formatRupees = (paise: number) => new Intl.NumberFormat("en-IN", {
  style: "currency", currency: "INR", maximumFractionDigits: 2,
}).format(paise / 100);

type BarcodeScanResult = { rawValue: string };
type BarcodeScanner = { detect: (video: HTMLVideoElement) => Promise<BarcodeScanResult[]> };
declare global {
  interface Window {
    BarcodeDetector?: new (options?: { formats: string[] }) => BarcodeScanner;
  }
}

export default function App() {
  const [activePage, setActivePage] = useState(() => {
    if (window.location.pathname === "/register") return "Register";
    if (window.location.pathname === "/forgot-password") return "Forgot Password";
    if (window.location.pathname === "/resend-verification") return "Resend Verification";
    if (window.location.pathname === "/reset-password") return "Reset Password";
    if (window.location.pathname === "/verify-email") return "Verify Email";
    if (window.location.pathname === "/login") return "Sign in";
    if (window.location.pathname === "/logout" && !localStorage.getItem("kolte_authenticated")) return "Sign out";
    return window.location.pathname === "/dashboard"
      ? localStorage.getItem("kolte_authenticated") ? "Dashboard" : "Sign in"
      : "Home";
  });
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [records, setRecords] = useState<Array<Record<string, unknown>>>([]);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [showModal, setShowModal] = useState(false);
  const [productDialog, setProductDialog] = useState<ProductDialog | null>(null);
  const [productImageKeys, setProductImageKeys] = useState<string[]>([]);
  const [productImageFiles, setProductImageFiles] = useState<File[]>([]);
  const [productCategories, setProductCategories] = useState<Array<Record<string, unknown>>>([]);
  const [productHistory, setProductHistory] = useState<Array<Record<string, unknown>>>([]);
  const [productCategoryFilter, setProductCategoryFilter] = useState("all");
  const [productSort, setProductSort] = useState("name");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const cameraRef = useRef<MediaStream | null>(null);
  const [setupRequired, setSetupRequired] = useState(false);
  const [search, setSearch] = useState("");
  const [period, setPeriod] = useState("This Month");
  const [productOptions, setProductOptions] = useState<Array<Record<string, unknown>>>([]);
  const [posProduct, setPosProduct] = useState("");
  const [posQuantity, setPosQuantity] = useState(1);
  const [reportRecords, setReportRecords] = useState<Array<Record<string, unknown>>>([]);
  const [activeReport, setActiveReport] = useState("");
  const [businessSettings, setBusinessSettings] = useState({ name: "", gstin: "" });
  const [busy, setBusy] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [logoutWarning, setLogoutWarning] = useState("");
  const [authMessage, setAuthMessage] = useState("");
  const token = localStorage.getItem("kolte_authenticated");
  const isAuthPage = ["Sign in", "Sign out", "Register", "Forgot Password", "Reset Password", "Verify Email", "Resend Verification"].includes(activePage);
  const isPublicHome = activePage === "Home";

  const openSignIn = () => {
    setError("");
    setAuthMessage("");
    setActivePage("Sign in");
    setShowModal(false);
    if (window.location.pathname !== "/login") {
      window.history.pushState({ authPage: "login" }, "", "/login");
    }
  };

  const openAuthPage = (page: "Register" | "Forgot Password" | "Reset Password" | "Resend Verification") => {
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

  const entityForPage: Record<string, string> = {
    Sales: "transactions/sales", Purchase: "transactions/purchases", Inventory: "products",
    Accounts: "accounts", Customers: "contacts/customers", Suppliers: "contacts/suppliers", Users: "users",
    Categories: "categories", Expenses: "expenses", Invoices: "transactions/invoices",
    Payments: "transactions/payments",
  };

  const loadRecords = async (page: string) => {
    const entity = entityForPage[page];
    if (!entity || !token) {
      setRecords([]);
      return;
    }
    const response = await apiFetch(`${API_BASE}/${entity}`);
    const body = await response.json() as { records?: Array<Record<string, unknown>>; error?: string };
    if (!response.ok) throw new Error(body.error ?? `Could not load ${page}.`);
    setRecords(body.records ?? []);
  };

  useEffect(() => {
    apiFetch(`${API_BASE}/auth/setup-status`)
      .then(async (response) => {
        if (!response.ok) throw new Error("Could not check the initial setup status.");
        const result = await response.json() as { setupRequired: boolean };
        setSetupRequired(result.setupRequired);
      })
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not check setup status."));
  }, []);

  useEffect(() => {
    if (activePage !== "Verify Email") return;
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
      const body = await response.json() as { message?: string; error?: string };
      if (!response.ok) throw new Error(body.error ?? "Email verification failed.");
      setAuthMessage(body.message ?? "Email verified.");
      setActivePage("Sign in");
      window.history.replaceState({ authPage: "login" }, "", "/login");
    }).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Email verification failed."));
  }, [activePage]);

  const loadDashboard = async () => {
    if (!token) return;
    const response = await apiFetch(`${API_BASE}/dashboard`);
    const body = await response.json() as Dashboard & { error?: string };
    if (!response.ok) throw new Error(body.error ?? "Dashboard data could not be loaded.");
    setDashboard(body);
  };

  useEffect(() => {
    if (!token) return;
    loadDashboard().catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Dashboard data could not be loaded."));
  }, [token]);

  useEffect(() => {
    setError("");
    setSearch("");
    if (activePage !== "Dashboard" && activePage !== "POS (Billing)" &&
        !["Sales", "Purchase", "Invoices", "Customers", "Suppliers", "Users", "Payments"].includes(activePage)) {
      loadRecords(activePage).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not load module."));
    }
    if (activePage === "Inventory" && token) {
      apiFetch(`${API_BASE}/categories`)
        .then(async (response) => {
          const result = await response.json() as { records?: Array<Record<string, unknown>>; error?: string };
          if (!response.ok) throw new Error(result.error ?? "Could not load product categories.");
          setProductCategories(result.records ?? []);
        })
        .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not load product categories."));
    }
    if (activePage === "POS (Billing)" && token) {
      apiFetch(`${API_BASE}/products`)
        .then(async (response) => {
          const result = await response.json() as { records?: Array<Record<string, unknown>>; error?: string };
          if (!response.ok) throw new Error(result.error ?? "Could not load products.");
          setProductOptions((result.records ?? []).filter((product) => product.active === 1 || product.active === true));
        })
        .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not load products."));
    }
  }, [activePage]);

  useEffect(() => {
    if (!token) return;
    apiFetch(`${API_BASE}/business/profile`)
        .then(async (response) => {
          const result = await response.json() as { business?: { name: string; gstin: string | null }; error?: string };
          if (!response.ok) throw new Error(result.error ?? "Could not load business profile.");
          setBusinessSettings({ name: result.business?.name ?? "", gstin: result.business?.gstin ?? "" });
        })
        .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not load business profile."));
  }, [token]);

  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => setToast(""), 2600);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  useEffect(() => {
    const handlePopState = () => {
      if (!localStorage.getItem("kolte_authenticated")) returnToSignIn();
    };
    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted && !localStorage.getItem("kolte_authenticated")) handlePopState();
    };
    const handleStorage = (event: StorageEvent) => {
      if (event.key === "kolte_authenticated" && event.newValue === null) returnToSignIn();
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
    if (!token) return;
    apiFetch(`${API_BASE}/auth/session`)
      .then((response) => {
        if (response.status === 401) {
          returnToSignIn();
          return;
        }
        if (!response.ok) throw new Error("Could not verify the current session.");
      })
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not verify the current session."));
  }, [token]);

  const login = async (event: FormEvent<HTMLFormElement>) => {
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
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      });
      const body = await response.json() as { authenticated?: boolean; registered?: boolean; message?: string; error?: string };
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
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Sign in failed. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const saveRecord = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!token) {
      openSignIn();
      return;
    }
    const form = new FormData(event.currentTarget);
    const entity = entityForPage[activePage];
    if (!entity) return;
    const fields = Object.fromEntries(form.entries());
    const payload: Record<string, unknown> = { ...fields };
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
    const body = await response.json() as { error?: string };
    if (!response.ok) {
      setError(body.error ?? "Could not save record.");
      return;
    }
    setShowModal(false);
    setToast("Record saved");
    await loadRecords(activePage);
    await loadDashboard();
  };

  const runReport = async (report: string) => {
    if (!token) {
      openSignIn();
      return;
    }
    setError("");
    const response = await apiFetch(`${API_BASE}/reports/${report}`);
    const body = await response.json() as { records?: Array<Record<string, unknown>>; error?: string };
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
    const csv = [columns.join(","), ...reportRecords.map((row) => columns.map((column) =>
      `"${String(row[column] ?? "").replace(/"/g, '""')}"`,
    ).join(","))].join("\r\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    link.download = `${activeReport}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  const checkout = async () => {
    if (!token) return openSignIn();
    const product = productOptions.find((item) => item.id === posProduct);
    if (!product || !Number.isInteger(posQuantity) || posQuantity < 1) return setError("Choose a product and valid quantity.");
    setBusy(true);
    setError("");
    const idempotencyKey = sessionStorage.getItem("kolte_pending_sale_key") ?? crypto.randomUUID();
    sessionStorage.setItem("kolte_pending_sale_key", idempotencyKey);
    try {
      const response = await apiFetch(`${API_BASE}/sales`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
        body: JSON.stringify({ items: [{ productId: posProduct, quantity: posQuantity }] }),
      });
      const body = await response.json() as { error?: string; totalPaise?: number; reference?: string };
      if (!response.ok) throw new Error(body.error ?? "Checkout failed.");
      setToast(`Sale ${body.reference} created · ${formatRupees(body.totalPaise ?? 0)}`);
      sessionStorage.removeItem("kolte_pending_sale_key");
      setPosProduct("");
      setPosQuantity(1);
      await loadDashboard();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Checkout failed.");
    } finally {
      setBusy(false);
    }
  };

  const logout = async () => {
    if (signingOut) return;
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
    } catch {
      setLogoutWarning("This device was signed out, but the server could not be reached to revoke the session.");
    } finally {
      setSigningOut(false);
    }
  };

  const navigate = (page: string) => {
    if (page === "Dashboard" && !token) {
      openSignIn();
      return;
    }
    setActivePage(page);
    setShowModal(false);
    setProductDialog(null);
    setMobileMenuOpen(false);
    const path = page === "Dashboard" ? "/dashboard" : page === "Home" ? "/" : "";
    if (path && window.location.pathname !== path) window.history.pushState(null, "", path);
  };

  const stopBarcodeScanner = () => {
    cameraRef.current?.getTracks().forEach((track) => track.stop());
    cameraRef.current = null;
    setScannerOpen(false);
  };

  const startBarcodeScanner = async () => {
    if (!window.BarcodeDetector) {
      setError("This browser does not support camera barcode scanning. Select a product from the list instead.");
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("Camera access requires HTTPS or localhost and your camera permission.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } } });
      cameraRef.current = stream;
      setScannerOpen(true);
      await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
      if (!videoRef.current) throw new Error("Camera preview could not be initialized.");
      videoRef.current.srcObject = stream;
      await videoRef.current.play();
      const detector = new window.BarcodeDetector({
        formats: ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "qr_code"],
      });
      const scan = async () => {
        if (!cameraRef.current || !videoRef.current) return;
        let result: BarcodeScanResult | undefined;
        try {
          [result] = await detector.detect(videoRef.current);
        } catch (cause) {
          stopBarcodeScanner();
          setError(cause instanceof Error ? `Barcode scan failed: ${cause.message}` : "Barcode scan failed.");
          return;
        }
        if (result) {
          const product = productOptions.find((item) =>
            [item.sku, item.barcode].some((code) => String(code ?? "").toLowerCase() === result.rawValue.toLowerCase()),
          );
          if (product) {
            setPosProduct(String(product.id));
            setError("");
            stopBarcodeScanner();
            return;
          }
          setError(`No product matches barcode ${result.rawValue}.`);
        }
        if (cameraRef.current) window.requestAnimationFrame(() => { void scan(); });
      };
      void scan();
    } catch (cause) {
      stopBarcodeScanner();
      setError(cause instanceof Error ? `Could not start barcode scanning: ${cause.message}` : "Could not start barcode scanning.");
    }
  };

  useEffect(() => () => {
    cameraRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  const openCreate = async () => {
    if (!token) {
      openSignIn();
      return;
    }
    if (activePage === "Sales" || activePage === "Purchase") {
      try {
        const response = await apiFetch(`${API_BASE}/products`);
        const body = await response.json() as { records?: Array<Record<string, unknown>>; error?: string };
        if (!response.ok) throw new Error(body.error ?? "Could not load products.");
        setProductOptions(body.records ?? []);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Could not load products.");
        return;
      }
    }
    setShowModal(true);
  };

  const openProductForm = (product: Record<string, unknown> | null = null) => {
    if (!token) {
      openSignIn();
      return;
    }
    if (activePage !== "Inventory") navigate("Inventory");
    let images: string[] = [];
    if (product && typeof product.images_json === "string") {
      try {
        const parsed: unknown = JSON.parse(product.images_json);
        if (Array.isArray(parsed) && parsed.every((key) => typeof key === "string")) images = parsed;
      } catch {
        setError("This product's saved image list could not be read.");
        return;
      }
    }
    setProductImageKeys(images);
    setProductImageFiles([]);
    setProductDialog({ kind: "form", product });
  };

  const openProductHistory = async (product: Record<string, unknown>) => {
    setError("");
    try {
      const response = await apiFetch(`${API_BASE}/products/${encodeURIComponent(String(product.id))}/stock-history`);
      const body = await response.json() as { records?: Array<Record<string, unknown>>; error?: string };
      if (!response.ok) throw new Error(body.error ?? "Could not load stock history.");
      setProductHistory(body.records ?? []);
      setProductDialog({ kind: "history", product });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load stock history.");
    }
  };

  const saveProduct = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!token) return openSignIn();
    const dialog = productDialog;
    if (!dialog || dialog.kind !== "form") return;
    const form = new FormData(event.currentTarget);
    const files = productImageFiles;
    if (productImageKeys.length + files.length > 5) {
      setError("A product can have up to 5 images.");
      return;
    }
    setBusy(true);
    setError("");
    let uploadedKeys: string[] = [];
    try {
      if (files.length) {
        const upload = new FormData();
        files.forEach((file) => upload.append("images", file));
        const uploadResponse = await apiFetch(`${API_BASE}/products/images`, { method: "POST", body: upload });
        const uploadBody = await uploadResponse.json() as { keys?: string[]; error?: string };
        if (!uploadResponse.ok) throw new Error(uploadBody.error ?? "Product images could not be uploaded.");
        uploadedKeys = uploadBody.keys ?? [];
      }
      const payload = {
        name: form.get("name"),
        sku: form.get("sku"),
        categoryId: form.get("categoryId"),
        description: form.get("description"),
        purchasePrice: form.get("purchasePrice"),
        sellingPrice: form.get("sellingPrice"),
        discountPrice: form.get("discountPrice"),
        openingQuantity: dialog.product ? 0 : form.get("openingQuantity"),
        unit: form.get("unit"),
        brand: form.get("brand"),
        barcode: form.get("barcode"),
        status: form.get("status"),
        gstRate: form.get("gstRate"),
        lowStockThreshold: form.get("lowStockThreshold"),
        images: [...productImageKeys, ...uploadedKeys],
      };
      const path = dialog.product
        ? `${API_BASE}/products/${encodeURIComponent(String(dialog.product.id))}`
        : `${API_BASE}/products`;
      const response = await apiFetch(path, {
        method: dialog.product ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = await response.json() as { error?: string };
      if (!response.ok) throw new Error(body.error ?? "Could not save product.");
      const oldImages = dialog.product && typeof dialog.product.images_json === "string"
        ? JSON.parse(dialog.product.images_json) as string[] : [];
      const currentImages = [...productImageKeys, ...uploadedKeys];
      const removedImages = oldImages.filter((key) => !currentImages.includes(key));
      for (const key of removedImages) {
        const cleanup = await apiFetch(`${API_BASE}/products/images`, {
          method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key }),
        });
        if (!cleanup.ok && cleanup.status !== 409) {
          setError("Product saved, but one removed image could not be cleaned up.");
        }
      }
      uploadedKeys = [];
      setProductDialog(null);
      setProductImageKeys([]);
      setProductImageFiles([]);
      setToast(dialog.product ? "Product updated" : "Product added");
      await loadRecords("Inventory");
      await loadDashboard();
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Could not save product.";
      let cleanupFailed = false;
      if (uploadedKeys.length) {
        try {
          const cleanupResults = await Promise.all(uploadedKeys.map((key) =>
            apiFetch(`${API_BASE}/products/images`, {
              method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key }),
            }),
          ));
          cleanupFailed = cleanupResults.some((result) => !result.ok && result.status !== 409);
        } catch {
          cleanupFailed = true;
        }
      }
      setError(cleanupFailed ? `${message} Some unlinked images could not be cleaned up.` : message);
    } finally {
      setBusy(false);
    }
  };

  const saveStockAdjustment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!token || !productDialog || productDialog.kind !== "stock") return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const response = await apiFetch(
        `${API_BASE}/products/${encodeURIComponent(String(productDialog.product.id))}/stock-adjustments`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            direction: form.get("direction"),
            quantity: form.get("quantity"),
            notes: form.get("notes"),
          }),
        },
      );
      const body = await response.json() as { error?: string };
      if (!response.ok) throw new Error(body.error ?? "Stock adjustment failed.");
      setProductDialog(null);
      setToast("Stock adjusted");
      await loadRecords("Inventory");
      await loadDashboard();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Stock adjustment failed.");
    } finally {
      setBusy(false);
    }
  };

  const deleteProduct = async (product: Record<string, unknown>) => {
    const name = String(product.name ?? "this product");
    if (!window.confirm(`Delete "${name}"? It will be deactivated so existing sales and stock history remain intact.`)) return;
    setError("");
    try {
      const response = await apiFetch(`${API_BASE}/products/${encodeURIComponent(String(product.id))}`, { method: "DELETE" });
      const body = await response.json() as { error?: string };
      if (!response.ok) throw new Error(body.error ?? "Could not delete product.");
      setToast("Product deactivated");
      await loadRecords("Inventory");
      await loadDashboard();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not delete product.");
    }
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
  const visibleProducts = visibleRecords
    .filter((record) => productCategoryFilter === "all" || String(record.category_id ?? "") === productCategoryFilter)
    .sort((left, right) => {
      if (productSort === "price-asc") return Number(left.unit_price_paise ?? 0) - Number(right.unit_price_paise ?? 0);
      if (productSort === "price-desc") return Number(right.unit_price_paise ?? 0) - Number(left.unit_price_paise ?? 0);
      if (productSort === "stock-asc") return Number(left.stock_quantity ?? 0) - Number(right.stock_quantity ?? 0);
      if (productSort === "stock-desc") return Number(right.stock_quantity ?? 0) - Number(left.stock_quantity ?? 0);
      return String(left.name ?? "").localeCompare(String(right.name ?? ""));
    });
  const moduleName = activePage === "Purchase" ? "Purchase" : activePage;

  if (isPublicHome) {
    return <PublicHome token={Boolean(token)} onLogin={openSignIn} onDashboard={() => navigate("Dashboard")} />;
  }

  return (
    <div className={`app-shell${isAuthPage ? " auth-shell" : ""}`}>
      {mobileMenuOpen && <button className="mobile-nav-backdrop" aria-label="Close navigation menu" onClick={() => setMobileMenuOpen(false)} />}
      {!isAuthPage && <aside className={`sidebar${mobileMenuOpen ? " is-open" : ""}`}>
        <button className="brand" onClick={() => navigate("Dashboard")}><span className="brand-mark">🛒</span><span><b>Kolte<br />Business Hub</b><small>Shop · Sell · Grow</small></span></button>
        <nav>{pages.map(([icon, label]) => <button className={activePage === label ? "active" : ""} aria-current={activePage === label ? "page" : undefined} onClick={() => navigate(label)} key={label}><span>{icon}</span>{label}</button>)}</nav>
        <div className="premium"><strong>✦</strong><b>Business Management</b><small>Kolte Business Hub</small></div>
      </aside>}
      <main className="main">
        {!isAuthPage && <header className="topbar">
          <button className="mobile-menu-button" aria-label="Open navigation menu" aria-expanded={mobileMenuOpen} onClick={() => setMobileMenuOpen(!mobileMenuOpen)}>☰</button>
          <button className="store" onClick={() => navigate("Invoices")}><span>▣</span><span><b>{businessSettings.name || "Kolte Business Hub"}</b><small>Business workspace</small></span><b>⌄</b></button>
          <input aria-label="Search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search products, customers..." />
          {token ? <button className="logout-button" onClick={logout} disabled={signingOut}>{signingOut ? "Signing out…" : "Sign out"}</button> : <button className="login-button" onClick={openSignIn}>Sign in</button>}
        </header>}
        <section className="content">
          {toast && <div className="toast">{toast}</div>}
          {error && activePage !== "Sign in" && <div className="notice" role="status">{error}</div>}
          {activePage === "Sign in" || activePage === "Register" || activePage === "Forgot Password" || activePage === "Resend Verification" || activePage === "Reset Password" || activePage === "Verify Email" ? (
            <section className="panel auth-card">
              <div className="auth-brand"><span className="brand-mark">🛒</span><div><b>Kolte Business Hub</b><small>Powered by Kolte Group</small></div></div>
          <h1>{activePage === "Register" ? "Create your account" : activePage === "Forgot Password" ? "Reset your password" : activePage === "Resend Verification" ? "Verify your email" : activePage === "Reset Password" ? "Choose a new password" : activePage === "Verify Email" ? "Verify your email" : setupRequired ? "Create your business workspace" : "Welcome back"}</h1>
          <p>{activePage === "Register" ? "Create your Kolte Business Hub account." : activePage === "Forgot Password" ? "We’ll send a reset link if a verified account matches your email." : activePage === "Resend Verification" ? "Request another email verification link." : activePage === "Reset Password" ? "Choose a new password for your account." : activePage === "Verify Email" ? "Checking your email verification link…" : setupRequired ? "Set up your business and owner account to get started." : "Sign in to securely access your business workspace."}</p>
          {authMessage && <div className="auth-success" role="status">{authMessage}</div>}
              <form className="auth-form" onSubmit={login}>
            {activePage === "Verify Email" ? <div className="auth-pending">Your verification status will be confirmed shortly.</div> :
              activePage === "Register" ? <>
              <label>Full Name<input name="fullName" autoComplete="name" minLength={2} maxLength={120} required /></label>
              <label>Email Address<input name="email" type="email" autoComplete="email" maxLength={254} required /></label>
              <label>Password<input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={72} required /><small>Use at least 12 characters (maximum 72 characters for bcrypt).</small></label>
              <label>Confirm Password<input name="confirmPassword" type="password" autoComplete="new-password" minLength={12} maxLength={72} required /></label>
            </> : activePage === "Forgot Password" || activePage === "Resend Verification" ? <>
              <label>Email Address<input name="email" type="email" autoComplete="email" maxLength={254} required /></label>
            </> : activePage === "Reset Password" ? <>
              <label>New Password<input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={72} required /></label>
              <label>Confirm New Password<input name="confirmPassword" type="password" autoComplete="new-password" minLength={12} maxLength={72} required /></label>
            </> : setupRequired ? <>
                  <label>Business name<input name="businessName" autoComplete="organization" required /></label>
                  <label>First store name<input name="storeName" required /></label>
                  <label>Owner name<input name="name" autoComplete="name" required /></label>
              <label>Email Address<input name="email" type="email" autoComplete="email" required /></label>
              <label>Password<input name="password" type="password" autoComplete="new-password" minLength={12} required /><small>Use at least 12 characters. Save this password securely.</small></label>
            </> : activePage === "Sign in" ? <>
              <label>Email Address<input name="email" type="email" autoComplete="username" maxLength={254} required /></label>
              <label>Password<input name="password" type="password" autoComplete="current-password" maxLength={256} required /></label>
              <div className="auth-options"><label className="remember-option"><input name="rememberMe" type="checkbox" /> Remember me</label><button className="auth-link" type="button" onClick={() => openAuthPage("Forgot Password")}>Forgot Password?</button></div>
            </> : null}
                {error && <div className="form-error" role="alert">{error}</div>}
            {activePage !== "Verify Email" && <button className="primary" type="submit" disabled={busy}>{busy ? "Please wait…" : activePage === "Register" ? "Create Account" : activePage === "Forgot Password" ? "Send Reset Link" : activePage === "Resend Verification" ? "Send Verification Link" : activePage === "Reset Password" ? "Save New Password" : setupRequired ? "Create workspace" : "Sign In"}</button>}
              </form>
          {activePage === "Sign in" && !setupRequired && <p className="auth-switch">New to Kolte Business Hub? <button className="auth-link" onClick={() => openAuthPage("Register")}>Create New Account</button></p>}
          {activePage === "Sign in" && !setupRequired && <p className="auth-switch"><button className="auth-link" onClick={() => openAuthPage("Resend Verification")}>Resend verification email</button></p>}
          {activePage === "Register" && <p className="auth-switch">Already registered? <button className="auth-link" onClick={openSignIn}>Sign In</button></p>}
          {(activePage === "Forgot Password" || activePage === "Resend Verification" || activePage === "Reset Password") && <p className="auth-switch"><button className="auth-link" onClick={openSignIn}>Back to Sign In</button></p>}
            </section>
          ) : activePage === "Sign out" ? (
            <section className="panel signed-out-page">
              <span className="signed-out-icon">{signingOut ? "…" : "✓"}</span>
              <h1>{signingOut ? "Revoking your session…" : logoutWarning ? "Signed out on this device" : "Signed out successfully"}</h1>
              <p>{signingOut ? "Your sign-in state has been cleared. Please wait while we revoke the server session." : logoutWarning ? "Your local sign-in state was cleared. Review the session warning below." : "Your session has ended and this device no longer has access to your business workspace."}</p>
              {logoutWarning && <div className="notice" role="status">{logoutWarning}</div>}
              <button className="primary" disabled={signingOut} onClick={openSignIn}>Continue to sign in</button>
            </section>
          ) : activePage === "Dashboard" ? (
            <>
              <div className="heading"><div><h1>Dashboard</h1><p>Your business at a glance</p></div><div className="heading-actions"><button className="primary" onClick={() => openProductForm()}>+ Add Product</button><select className="period" value={period} onChange={(event) => setPeriod(event.target.value)}><option>This Month</option><option>This Quarter</option><option>This Year</option></select><button className="primary" onClick={() => loadDashboard().catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Refresh failed."))}>Refresh</button></div></div>
              {!token && <div className="notice">Sign in to load live business data. No sample or placeholder financial figures are shown.</div>}
              <div className="stats">{stats.map((item) => <article className={`stat ${item.color}`} key={item.label}><span className="stat-icon">{item.icon}</span><div><small>{item.label}</small><strong>{item.value}</strong></div><span className="spark">⌁</span></article>)}</div>
              <div className="product-stat-grid">
                <article><small>Total Products</small><strong>{dashboard?.productStats.total ?? "—"}</strong></article>
                <article><small>Active Products</small><strong>{dashboard?.productStats.active ?? "—"}</strong></article>
                <article className="warning"><small>Low Stock</small><strong>{dashboard?.productStats.lowStock ?? "—"}</strong></article>
                <article className="danger"><small>Out of Stock</small><strong>{dashboard?.productStats.outOfStock ?? "—"}</strong></article>
                <article><small>Inventory Value</small><strong>{dashboard ? formatRupees(dashboard.productStats.inventoryValuePaise) : "—"}</strong></article>
                <article><small>Total Stock</small><strong>{dashboard ? dashboard.stockQuantity.toLocaleString("en-IN") : "—"}</strong></article>
              </div>
              <div className="dashboard-grid">
                <section className="panel"><div className="panel-title"><h2>▥ &nbsp;Sales Overview</h2><span>{period}</span></div><div className="empty-chart"><span>▥</span><b>Sales activity will appear here</b><small>Once sales are recorded in the system.</small></div></section>
                <section className="panel"><div className="panel-title"><h2>◷ &nbsp;Recent Bills</h2><button className="link-button" onClick={() => navigate("Invoices")}>View all →</button></div>{dashboard?.recentInvoices.length ? dashboard.recentInvoices.map((invoice) => <div className="invoice-row" key={invoice.id}><b>{invoice.invoiceNumber}</b><span>{formatRupees(invoice.totalPaise)}</span><small>{invoice.status}</small></div>) : <div className="empty-list">No invoices to display yet.</div>}</section>
                <section className="panel"><div className="panel-title"><h2>▤ &nbsp;Recent Sales</h2><button className="link-button" onClick={() => navigate("Sales")}>View all →</button></div>{dashboard?.recentSales.length ? dashboard.recentSales.map((sale) => <div className="invoice-row" key={String(sale.id)}><b>{String(sale.reference)}</b><span>{formatRupees(Number(sale.total_paise ?? 0))}</span><small>{String(sale.contact_name ?? "—")}</small></div>) : <div className="empty-list">No sales recorded.</div>}</section>
                <section className="panel"><div className="panel-title"><h2>▣ &nbsp;Recent Purchases</h2><button className="link-button" onClick={() => navigate("Purchase")}>View all →</button></div>{dashboard?.recentPurchases.length ? dashboard.recentPurchases.map((purchase) => <div className="invoice-row" key={String(purchase.id)}><b>{String(purchase.reference)}</b><span>{formatRupees(Number(purchase.total_paise ?? 0))}</span><small>{String(purchase.contact_name ?? "—")}</small></div>) : <div className="empty-list">No purchases recorded.</div>}</section>
                <section className="panel"><div className="panel-title"><h2>◇ &nbsp;Inventory Summary</h2><button className="link-button" onClick={() => navigate("Inventory")}>Manage products →</button></div><div className="inventory-count"><strong>{dashboard?.productStats.total ?? "—"}</strong><span>Products in catalog</span></div><div className="empty-list">{dashboard ? `${dashboard.productStats.lowStock} low stock · ${dashboard.productStats.outOfStock} out of stock` : "Inventory metrics load with your business data."}</div><button className="link-button product-add-inline" onClick={() => openProductForm()}>+ Add Product</button></section>
                <section className="panel"><div className="panel-title"><h2>▦ &nbsp;Accounting Overview</h2><span>Financial year</span></div><button className="accounting-placeholder" onClick={() => navigate("Accounts")}>View posted journal balances</button></section>
                <section className="panel quick-pos"><div className="panel-title"><h2>🛒 &nbsp;Quick POS (Billing)</h2></div><button className="pos-launch" onClick={() => navigate("POS (Billing)")}>Open Point of Sale</button></section>
                <section className="panel"><div className="panel-title"><h2>▤ &nbsp;GST Reports</h2><button className="link-button" onClick={() => navigate("GST & Reports")}>View all →</button></div><div className="report-links"><button onClick={() => navigate("GST & Reports")}>Sales report</button><button onClick={() => navigate("GST & Reports")}>Purchase report</button><button onClick={() => navigate("GST & Reports")}>GST summary</button><button onClick={() => navigate("GST & Reports")}>GSTR-1</button></div></section>
              </div>
            </>
          ) : activePage === "POS (Billing)" ? (
            <><div className="heading"><div><h1>POS (Billing)</h1><p>Create and calculate a live sale</p></div></div>{!token ? <div className="notice">Sign in to bill products from your store.</div> : null}<section className="pos-page"><div className="pos-product-controls"><select aria-label="Select product" value={posProduct} onChange={(event) => setPosProduct(event.target.value)}><option value="">Search or select a product</option>{productOptions.map((product) => <option key={String(product.id)} value={String(product.id)}>{String(product.name)} · {formatRupees(Number(product.discount_price_paise ?? product.unit_price_paise ?? 0))}</option>)}</select><input type="number" min="1" value={posQuantity} onChange={(event) => setPosQuantity(Number(event.target.value))} aria-label="Quantity" /><button className="scan-button" type="button" onClick={() => scannerOpen ? stopBarcodeScanner() : void startBarcodeScanner()}>{scannerOpen ? "Stop camera" : "Scan barcode"}</button></div>{scannerOpen && <video ref={videoRef} className="scanner-video" muted playsInline aria-label="Camera barcode scanner" />}<div className="pos-preview"><span>Estimated total</span><b>{formatRupees((Number(productOptions.find((item) => item.id === posProduct)?.discount_price_paise ?? productOptions.find((item) => item.id === posProduct)?.unit_price_paise ?? 0) * posQuantity) * (1 + Number(productOptions.find((item) => item.id === posProduct)?.gst_rate ?? 0) / 100))}</b></div><button className="primary" disabled={!token || !posProduct || posQuantity < 1 || busy} onClick={checkout}>{busy ? "Saving…" : "Complete sale"}</button></section></>
          ) : activePage === "Inventory" ? (
            <>
              <div className="heading"><div><h1>Product &amp; Inventory Management</h1><p>Manage your catalog, pricing, images and live stock.</p></div><button className="primary" onClick={() => openProductForm()}>+ Add Product</button></div>
              <div className="product-stat-grid">
                <article><small>Total Products</small><strong>{records.length}</strong></article>
                <article><small>Active Products</small><strong>{records.filter((record) => record.active === 1 || record.active === true).length}</strong></article>
                <article className="warning"><small>Low Stock</small><strong>{records.filter((record) => Number(record.stock_quantity ?? 0) > 0 && Number(record.stock_quantity ?? 0) <= Number(record.low_stock_threshold ?? 5)).length}</strong></article>
                <article className="danger"><small>Out of Stock</small><strong>{records.filter((record) => Number(record.stock_quantity ?? 0) <= 0).length}</strong></article>
                <article><small>Inventory Value</small><strong>{formatRupees(records.reduce((total, record) => total + Number(record.purchase_price_paise ?? 0) * Math.max(0, Number(record.stock_quantity ?? 0)), 0))}</strong></article>
              </div>
              <div className="product-toolbar">
                <input aria-label="Search products" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name, SKU, barcode or brand…" />
                <select aria-label="Filter by category" value={productCategoryFilter} onChange={(event) => setProductCategoryFilter(event.target.value)}>
                  <option value="all">All categories</option>
                  {productCategories.map((category) => <option key={String(category.id)} value={String(category.id)}>{String(category.name)}</option>)}
                </select>
                <select aria-label="Sort products" value={productSort} onChange={(event) => setProductSort(event.target.value)}>
                  <option value="name">Sort: Name</option><option value="price-asc">Price: Low to high</option>
                  <option value="price-desc">Price: High to low</option><option value="stock-asc">Stock: Low to high</option>
                  <option value="stock-desc">Stock: High to low</option>
                </select>
              </div>
              <section className="data-panel product-table-wrap"><table className="product-table"><thead><tr><th>Product</th><th>Category</th><th>Purchase</th><th>Selling</th><th>Discount</th><th>Available Stock</th><th>Status</th><th>Actions</th></tr></thead><tbody>
                {visibleProducts.length ? visibleProducts.map((product) => {
                  const quantity = Number(product.stock_quantity ?? 0);
                  const active = product.active === 1 || product.active === true;
                  const stockLabel = quantity <= 0 ? "Out of stock" : quantity <= Number(product.low_stock_threshold ?? 5) ? "Low stock" : "In stock";
                  return <tr key={String(product.id)}>
                    <td><div className="product-cell"><ProductImage imageKey={getFirstProductImage(product.images_json)} alt={String(product.name)} /><span><b>{String(product.name)}</b><small>SKU {String(product.sku ?? "—")} · {String(product.brand ?? "No brand")}</small></span></div></td>
                    <td>{String(product.category_name ?? "Uncategorized")}</td>
                    <td>{formatRupees(Number(product.purchase_price_paise ?? 0))}</td>
                    <td>{formatRupees(Number(product.unit_price_paise ?? 0))}</td>
                    <td>{product.discount_price_paise == null ? "—" : formatRupees(Number(product.discount_price_paise))}</td>
                    <td><b>{quantity.toLocaleString("en-IN")} {String(product.unit ?? "Piece")}</b><small className={`stock-label ${quantity <= 0 ? "out" : quantity <= Number(product.low_stock_threshold ?? 5) ? "low" : ""}`}>{stockLabel}</small></td>
                    <td><span className={`product-status ${active ? "active" : "inactive"}`}>{active ? "Active" : "Inactive"}</span></td>
                    <td><div className="product-actions"><button onClick={() => openProductForm(product)}>Edit</button><button onClick={() => setProductDialog({ kind: "stock", product })}>Adjust stock</button><button onClick={() => void openProductHistory(product)}>History</button>{active && <button className="delete-action" onClick={() => void deleteProduct(product)}>Delete</button>}</div></td>
                  </tr>;
                }) : <tr><td colSpan={8} className="empty-table">{token ? "No products match your search. Add your first product to begin." : "Sign in to manage products."}</td></tr>}
              </tbody></table></section>
            </>
          ) : activePage === "GST & Reports" ? (
            <><div className="heading"><div><h1>GST & Reports</h1><p>Generate financial and tax reports</p></div>{activeReport && <button className="primary" onClick={downloadReport}>Download CSV</button>}</div><div className="module-grid">{[["Sales Report","sales-report"],["Purchase Report","purchase-report"],["GST Summary","gst-summary"],["GSTR-1","gstr-1"],["Stock Report","stock-report"],["Profit & Loss","profit-loss"]].map(([label, report]) => <button className="module-card" key={report} onClick={() => runReport(report)}><strong>{label}</strong><span>Generate report →</span></button>)}</div>{activeReport && <section className="data-panel report-table"><h2>{activeReport.replace(/-/g, " ")}</h2><table><thead><tr>{reportRecords[0] ? Object.keys(reportRecords[0]).map((key) => <th key={key}>{key.replace(/_/g, " ")}</th>) : <th>Result</th>}</tr></thead><tbody>{reportRecords.length ? reportRecords.map((row, index) => <tr key={String(row.id ?? index)}>{Object.entries(row).map(([key, value]) => <td key={key}>{key.endsWith("_paise") && typeof value === "number" ? formatRupees(value) : String(value ?? "—")}</td>)}</tr>) : <tr><td className="empty-table">No records available for this report.</td></tr>}</tbody></table></section>}</>
          ) : ["Sales", "Purchase", "Invoices", "Customers", "Suppliers", "Users", "Payments"].includes(activePage) ? (
            <BusinessModule page={activePage} token={Boolean(token)} search={search} onToast={setToast} onBusinessName={(name) => setBusinessSettings((current) => ({ ...current, name }))} />
          ) : (
            <><div className="heading"><div><h1>{moduleName}</h1><p>Manage {moduleName.toLowerCase()} records</p></div>{entityForPage[activePage] && !["Invoices","Payments"].includes(activePage) && <button className="primary" onClick={openCreate}>+ Add {moduleName === "Purchase" ? "Purchase" : moduleName.replace(/s$/, "")}</button>}</div>
              <section className="data-panel"><table><thead><tr>{visibleRecords[0] ? Object.keys(visibleRecords[0]).slice(0, 6).map((key) => <th key={key}>{key.replace(/([A-Z])/g, " $1")}</th>) : <><th>Name / Reference</th><th>Status</th><th>Created</th></>}</tr></thead><tbody>{visibleRecords.length ? visibleRecords.map((record, index) => <tr key={String(record.id ?? index)}>{Object.entries(record).slice(0, 6).map(([key, value]) => <td key={key}>{typeof value === "number" && key.toLowerCase().includes("paise") ? formatRupees(value) : String(value ?? "—")}</td>)}</tr>) : <tr><td colSpan={6} className="empty-table">{token ? `No ${moduleName.toLowerCase()} records found.` : "Sign in to view live records."}</td></tr>}</tbody></table></section></>
          )}
        </section>
        {!isAuthPage && <footer>Kolte Business Hub <span>Secure business operations · Cloudflare Workers + D1</span></footer>}
      </main>
      {showModal && <div className="overlay"><form className="modal" onSubmit={saveRecord}><h2>Add {moduleName}</h2>{activePage === "Inventory" ? <><label>Name<input name="name" required /></label><label>SKU<input name="sku" /></label><label>Price (₹)<input name="unitPrice" type="number" min="0" step="0.01" required /></label><label>Opening stock<input name="openingQuantity" type="number" min="0" step="any" defaultValue="0" /></label><label>GST %<input name="gstRate" type="number" min="0" max="100" defaultValue="0" /></label></> : activePage === "Customers" || activePage === "Suppliers" ? <><label>Name<input name="name" required /></label><label>Phone<input name="phone" /></label><label>Email<input name="email" type="email" /></label><label>GSTIN<input name="gstin" /></label></> : activePage === "Sales" || activePage === "Purchase" ? <><label>Product<select name="productId" required defaultValue=""><option value="" disabled>Select product</option>{productOptions.map((product) => <option key={String(product.id)} value={String(product.id)}>{String(product.name)} · {formatRupees(Number(product.unit_price_paise ?? 0))}</option>)}</select></label><label>Quantity<input name="quantity" type="number" min="1" step="1" defaultValue="1" required /></label></> : activePage === "Accounts" ? <><label>Account name<input name="name" required /></label><label>Account code<input name="accountCode" required /></label><label>Account type<select name="accountType"><option value="asset">Asset</option><option value="liability">Liability</option><option value="equity">Equity</option><option value="income">Income</option><option value="expense">Expense</option></select></label></> : activePage === "Users" ? <><label>Name<input name="name" required /></label><label>Email<input name="email" type="email" autoComplete="username" required /></label><label>Temporary password<input name="password" type="password" autoComplete="new-password" minLength={12} required /></label><label>Role<select name="role"><option value="staff">Staff</option><option value="admin">Admin</option></select></label></> : activePage === "Categories" ? <><label>Category name<input name="name" required /></label></> : activePage === "Expenses" ? <><label>Description<input name="description" required /></label><label>Amount (₹)<input name="amount" type="number" min="0" step="0.01" required /></label></> : null}<div className="modal-actions"><button type="button" onClick={() => setShowModal(false)}>Cancel</button><button className="primary" type="submit">Save</button></div></form></div>}
        {productDialog && <div className="overlay product-overlay">
          {productDialog.kind === "form" ? <form className="modal product-form-modal" onSubmit={saveProduct}>
            <div className="product-modal-heading"><div><h2>{productDialog.product ? "Edit Product" : "Add Product"}</h2><p>Product data is saved to your business inventory.</p></div><button type="button" aria-label="Close product form" onClick={() => setProductDialog(null)}>×</button></div>
            <div className="product-form-grid">
              <label>Product Name<input name="name" required maxLength={160} defaultValue={String(productDialog.product?.name ?? "")} /></label>
              <label>Product SKU / Code<input name="sku" maxLength={64} defaultValue={String(productDialog.product?.sku ?? "")} /></label>
              <label>Product Category<select name="categoryId" defaultValue={String(productDialog.product?.category_id ?? "")}><option value="">Uncategorized</option>{productCategories.map((category) => <option key={String(category.id)} value={String(category.id)}>{String(category.name)}</option>)}</select></label>
              <label>Brand Name<input name="brand" maxLength={100} defaultValue={String(productDialog.product?.brand ?? "")} /></label>
              <label className="product-description-field">Product Description<textarea name="description" rows={3} maxLength={5000} defaultValue={String(productDialog.product?.description ?? "")} /></label>
              <label>Purchase Price (₹)<input name="purchasePrice" type="number" min="0" step="0.01" required defaultValue={(Number(productDialog.product?.purchase_price_paise ?? 0) / 100).toFixed(2)} /></label>
              <label>Selling Price (₹)<input name="sellingPrice" type="number" min="0" step="0.01" required defaultValue={(Number(productDialog.product?.unit_price_paise ?? 0) / 100).toFixed(2)} /></label>
              <label>Discount Price (₹)<input name="discountPrice" type="number" min="0" step="0.01" defaultValue={productDialog.product?.discount_price_paise == null ? "" : (Number(productDialog.product.discount_price_paise) / 100).toFixed(2)} /></label>
              {!productDialog.product && <label>Available Stock Quantity<input name="openingQuantity" type="number" min="0" step="any" defaultValue="0" /></label>}
              <label>Unit<input name="unit" list="product-unit-options" required defaultValue={String(productDialog.product?.unit ?? "Piece")} /><datalist id="product-unit-options"><option value="Piece" /><option value="Kg" /><option value="Gram" /><option value="Liter" /><option value="Milliliter" /><option value="Box" /><option value="Pack" /><option value="Meter" /><option value="Dozen" /></datalist></label>
              <label>Barcode<input name="barcode" maxLength={128} defaultValue={String(productDialog.product?.barcode ?? "")} /></label>
              <label>Product Status<select name="status" defaultValue={productDialog.product?.active === 0 || productDialog.product?.active === false ? "inactive" : "active"}><option value="active">Active</option><option value="inactive">Inactive</option></select></label>
              <label>GST Rate (%)<input name="gstRate" type="number" min="0" max="100" step="0.01" defaultValue={String(productDialog.product?.gst_rate ?? 0)} /></label>
              <label>Low Stock Alert At<input name="lowStockThreshold" type="number" min="0" step="any" defaultValue={String(productDialog.product?.low_stock_threshold ?? 5)} /></label>
            </div>
            <label className="product-upload-field">Product Images (up to 5, JPEG/PNG/WebP)<input name="images" type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(event) => setProductImageFiles(Array.from(event.currentTarget.files ?? []))} /></label>
            {(productImageKeys.length > 0 || productImageFiles.length > 0) && <div className="product-image-previews">
              {productImageKeys.map((key) => <div className="product-image-preview" key={key}><ProductImage imageKey={key} alt="Product image" /><button type="button" onClick={() => setProductImageKeys((current) => current.filter((item) => item !== key))}>Remove</button></div>)}
              {productImageFiles.map((file, index) => <div className="product-image-preview" key={`${file.name}-${index}`}><LocalImagePreview file={file} /><button type="button" onClick={() => setProductImageFiles((current) => current.filter((_, fileIndex) => fileIndex !== index))}>Remove</button></div>)}
            </div>}
            {error && <div className="form-error" role="alert">{error}</div>}
            <div className="modal-actions"><button type="button" onClick={() => { setProductDialog(null); setProductImageKeys([]); setProductImageFiles([]); }}>Cancel</button><button className="primary" type="submit" disabled={busy}>{busy ? "Saving…" : productDialog.product ? "Save Changes" : "Save Product"}</button></div>
          </form> : productDialog.kind === "stock" ? <form className="modal product-action-modal" onSubmit={saveStockAdjustment}>
            <h2>Adjust Stock</h2><p><b>{String(productDialog.product.name)}</b> · Current stock: {Number(productDialog.product.stock_quantity ?? 0)} {String(productDialog.product.unit ?? "Piece")}</p>
            <label>Adjustment<select name="direction"><option value="add">Add stock</option><option value="remove">Remove stock</option></select></label>
            <label>Quantity<input name="quantity" type="number" min="0.001" step="any" required /></label>
            <label>Reason / Note<input name="notes" maxLength={500} placeholder="Optional reference or reason" /></label>
            {error && <div className="form-error" role="alert">{error}</div>}
            <div className="modal-actions"><button type="button" onClick={() => setProductDialog(null)}>Cancel</button><button className="primary" type="submit" disabled={busy}>{busy ? "Saving…" : "Save Adjustment"}</button></div>
          </form> : <section className="modal product-history-modal">
            <div className="product-modal-heading"><div><h2>Stock History</h2><p>{String(productDialog.product.name)}</p></div><button type="button" aria-label="Close stock history" onClick={() => setProductDialog(null)}>×</button></div>
            <div className="data-panel"><table><thead><tr><th>Date</th><th>Movement</th><th>Quantity</th><th>Note</th></tr></thead><tbody>
              {productHistory.length ? productHistory.map((item) => <tr key={String(item.id)}><td>{new Date(Number(item.created_at)).toLocaleString()}</td><td>{String(item.movement_type ?? "—")}</td><td>{Number(item.quantity) > 0 ? "+" : ""}{Number(item.quantity)} {String(productDialog.product.unit ?? "Piece")}</td><td>{String(item.notes ?? item.reference_id ?? "—")}</td></tr>) : <tr><td className="empty-table" colSpan={4}>No stock movements recorded.</td></tr>}
            </tbody></table></div>
            <div className="modal-actions"><button className="primary" type="button" onClick={() => setProductDialog(null)}>Close</button></div>
          </section>}
        </div>}
    </div>
  );
}

type InvoicePayload = {
  invoice: Record<string, unknown>;
  items: Array<Record<string, unknown>>;
  payments: Array<Record<string, unknown>>;
};

type TransactionDraftLine = {
  productId: string;
  quantity: string;
  unitPrice: string;
  discount: string;
  gstRate: string;
};

type TransactionDraft = {
  contactId: string;
  date: string;
  invoiceNumber: string;
  billingAddress: string;
  deliveryAddress: string;
  deliveryStatus: string;
  paymentMethod: string;
  paidAmount: string;
  paidPaise: number | null;
  notes: string;
  items: TransactionDraftLine[];
};

const emptyTransactionDraft = (): TransactionDraft => ({
  contactId: "", date: new Date().toISOString().slice(0, 10), invoiceNumber: "",
  billingAddress: "", deliveryAddress: "", deliveryStatus: "pending",
  paymentMethod: "cash", paidAmount: "0", paidPaise: null, notes: "",
  items: [{ productId: "", quantity: "1", unitPrice: "", discount: "0", gstRate: "0" }],
});

async function responseJson<T>(response: Response): Promise<T & { error?: string }> {
  const body = await response.json() as T & { error?: string };
  if (!response.ok) throw new Error(body.error ?? "The request could not be completed.");
  return body;
}

function formatDate(value: unknown) {
  const date = new Date(Number(value));
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString("en-IN");
}

function BusinessModule({
  page, token, search, onToast, onBusinessName,
}: {
  page: string;
  token: boolean;
  search: string;
  onToast: (message: string) => void;
  onBusinessName: (name: string) => void;
}) {
  const [records, setRecords] = useState<Array<Record<string, unknown>>>([]);
  const [products, setProducts] = useState<Array<Record<string, unknown>>>([]);
  const [contacts, setContacts] = useState<Array<Record<string, unknown>>>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [editorType, setEditorType] = useState<"sales" | "purchases" | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<TransactionDraft>(emptyTransactionDraft);
  const [contactEditor, setContactEditor] = useState<Record<string, unknown> | null>(null);
  const [contactHistory, setContactHistory] = useState<{ name: string; records: Array<Record<string, unknown>> } | null>(null);
  const [userEditor, setUserEditor] = useState<Record<string, unknown> | null>(null);
  const [paymentTarget, setPaymentTarget] = useState<Record<string, unknown> | null>(null);
  const [invoice, setInvoice] = useState<InvoicePayload | null>(null);
  const [printWhenReady, setPrintWhenReady] = useState(false);
  const [profile, setProfile] = useState({ name: "", address: "", phone: "", email: "", gstin: "" });
  const isTransactions = page === "Sales" || page === "Purchase";
  const transactionType = page === "Purchase" ? "purchases" : "sales";
  const isContacts = page === "Customers" || page === "Suppliers";
  const contactType = page === "Suppliers" ? "suppliers" : "customers";
  const visibleRecords = records.filter((row) =>
    JSON.stringify(row).toLowerCase().includes(search.toLowerCase()),
  );

  const reload = async () => {
    if (!token) {
      setRecords([]);
      return;
    }
    setError("");
    try {
      const path = isTransactions ? `/transactions/${transactionType}`
        : page === "Invoices" ? "/transactions/invoices"
          : page === "Payments" ? "/transactions/payments"
            : isContacts ? `/contacts/${contactType}` : "/users";
      const result = await responseJson<{ records?: Array<Record<string, unknown>> }>(
        await apiFetch(`${API_BASE}${path}`),
      );
      setRecords(result.records ?? []);
      if (isTransactions) {
        const [productResult, contactResult] = await Promise.all([
          apiFetch(`${API_BASE}/products`).then((response) =>
            responseJson<{ records?: Array<Record<string, unknown>> }>(response)),
          apiFetch(`${API_BASE}/contacts/${transactionType === "sales" ? "customers" : "suppliers"}`).then((response) =>
            responseJson<{ records?: Array<Record<string, unknown>> }>(response)),
        ]);
        setProducts((productResult.records ?? []).filter((item) => item.active === 1 || item.active === true));
        setContacts((contactResult.records ?? []).filter((item) => item.active === 1 || item.active === true));
      }
      if (page === "Invoices") {
        const profileResult = await responseJson<{ business?: Record<string, unknown> }>(
          await apiFetch(`${API_BASE}/business/profile`),
        );
        const business = profileResult.business ?? {};
        setProfile({
          name: String(business.name ?? ""), address: String(business.address ?? ""),
          phone: String(business.phone ?? ""), email: String(business.email ?? ""),
          gstin: String(business.gstin ?? ""),
        });
        onBusinessName(String(business.name ?? ""));
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load business records.");
    }
  };

  useEffect(() => {
    void reload();
  }, [page, token]);

  useEffect(() => {
    if (!printWhenReady || !invoice) return;
    const timer = window.setTimeout(() => {
      window.print();
      setPrintWhenReady(false);
    }, 100);
    return () => window.clearTimeout(timer);
  }, [invoice, printWhenReady]);

  const loadInvoice = async (id: string, print = false): Promise<InvoicePayload | null> => {
    setBusy(true);
    setError("");
    try {
      const result = await responseJson<InvoicePayload>(
        await apiFetch(`${API_BASE}/transactions/invoices/${encodeURIComponent(id)}`),
      );
      setInvoice(result);
      setPrintWhenReady(print);
      return result;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load this invoice.");
      return null;
    } finally {
      setBusy(false);
    }
  };

  const openNewTransaction = () => {
    setEditingId(null);
    setDraft(emptyTransactionDraft());
    setEditorType(transactionType);
    setError("");
  };

  const editTransaction = async (type: "sales" | "purchases", id: string) => {
    setBusy(true);
    setError("");
    try {
      const result = await responseJson<{
        transaction: Record<string, unknown>;
        items: Array<Record<string, unknown>>;
      }>(await apiFetch(`${API_BASE}/transactions/${type}/${encodeURIComponent(id)}`));
      const transaction = result.transaction;
      setEditingId(id);
      setDraft({
        contactId: String(transaction.customer_id ?? transaction.supplier_id ?? ""),
        date: new Date(Number(transaction.transaction_date)).toISOString().slice(0, 10),
        invoiceNumber: String(type === "sales" ? transaction.sale_number : transaction.purchase_number),
        billingAddress: String(transaction.billing_address ?? transaction.supplier_address ?? ""),
        deliveryAddress: String(transaction.delivery_address ?? ""),
        deliveryStatus: String(transaction.delivery_status ?? "pending"),
        paymentMethod: String(transaction.payment_method ?? "cash"),
        paidAmount: (Number(transaction.paid_paise ?? 0) / 100).toFixed(2),
        paidPaise: Number(transaction.paid_paise ?? 0),
        notes: String(transaction.notes ?? ""),
        items: result.items.map((item) => ({
          productId: String(item.product_id),
          quantity: String(item.quantity),
          unitPrice: (Number(item.unit_price_paise) / 100).toFixed(2),
          discount: (Number(item.discount_paise ?? 0) / 100).toFixed(2),
          gstRate: String(item.gst_rate ?? 0),
        })),
      });
      setEditorType(type);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load transaction for editing.");
    } finally {
      setBusy(false);
    }
  };

  const saveTransaction = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editorType) return;
    setBusy(true);
    setError("");
    const payload = {
      contactId: draft.contactId,
      date: draft.date,
      invoiceNumber: draft.invoiceNumber || undefined,
      billingAddress: draft.billingAddress,
      deliveryAddress: draft.deliveryAddress,
      deliveryStatus: draft.deliveryStatus,
      paymentMethod: draft.paymentMethod,
      ...(draft.paidPaise === null ? { paidAmount: draft.paidAmount } : { paidPaise: draft.paidPaise }),
      notes: draft.notes,
      items: draft.items.map((item) => ({
        productId: item.productId,
        quantity: Number(item.quantity),
        unitPrice: item.unitPrice,
        discount: item.discount,
        gstRate: Number(item.gstRate),
      })),
    };
    try {
      const response = await apiFetch(
        `${API_BASE}/transactions/${editorType}${editingId ? `/${encodeURIComponent(editingId)}` : ""}`,
        {
          method: editingId ? "PUT" : "POST",
          headers: {
            "Content-Type": "application/json",
            ...(!editingId ? { "Idempotency-Key": crypto.randomUUID() } : {}),
          },
          body: JSON.stringify(payload),
        },
      );
      await responseJson<Record<string, unknown>>(response);
      setEditorType(null);
      onToast(editingId ? "Transaction updated" : "Transaction and invoice saved");
      await reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save this transaction.");
    } finally {
      setBusy(false);
    }
  };

  const recordPayment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!paymentTarget) return;
    const form = new FormData(event.currentTarget);
    const type = String(paymentTarget.invoice_type) === "purchases" ? "purchases" : "sales";
    const id = String(type === "sales" ? paymentTarget.sale_id : paymentTarget.purchase_id);
    setBusy(true);
    setError("");
    try {
      await responseJson(await apiFetch(`${API_BASE}/transactions/${type}/${encodeURIComponent(id)}/payments`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
        body: JSON.stringify({
          amount: form.get("amount"),
          paymentMethod: form.get("paymentMethod"),
          reference: form.get("reference"),
        }),
      }));
      setPaymentTarget(null);
      onToast("Payment recorded");
      await reload();
      if (invoice?.invoice.id === paymentTarget.id) await loadInvoice(String(paymentTarget.id));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not record payment.");
    } finally {
      setBusy(false);
    }
  };

  const openInvoiceFromRow = async (row: Record<string, unknown>, print = false) => {
    await loadInvoice(String(row.id), print);
  };

  const deleteInvoice = async (row: Record<string, unknown>) => {
    if (!window.confirm(`Void invoice ${String(row.invoice_number)}? Stock will be reversed and an audit record retained.`)) return;
    setBusy(true);
    setError("");
    try {
      await responseJson(await apiFetch(`${API_BASE}/transactions/invoices/${encodeURIComponent(String(row.id))}`, { method: "DELETE" }));
      onToast("Invoice voided");
      await reload();
      if (invoice?.invoice.id === row.id) setInvoice(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not void this invoice.");
    } finally {
      setBusy(false);
    }
  };

  const saveContact = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const id = typeof contactEditor?.id === "string" ? contactEditor.id : null;
    const payload = Object.fromEntries(form.entries());
    setBusy(true);
    setError("");
    try {
      await responseJson(await apiFetch(
        `${API_BASE}/contacts/${contactType}${id ? `/${encodeURIComponent(id)}` : ""}`,
        { method: id ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) },
      ));
      setContactEditor(null);
      onToast(id ? "Contact updated" : "Contact added");
      await reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save contact.");
    } finally {
      setBusy(false);
    }
  };

  const deleteContact = async (row: Record<string, unknown>) => {
    if (!window.confirm(`Deactivate ${String(row.name)}? Historical invoices will remain available.`)) return;
    setBusy(true);
    setError("");
    try {
      await responseJson(await apiFetch(`${API_BASE}/contacts/${contactType}/${encodeURIComponent(String(row.id))}`, { method: "DELETE" }));
      onToast("Contact deactivated");
      await reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not deactivate this contact.");
    } finally {
      setBusy(false);
    }
  };

  const openContactHistory = async (row: Record<string, unknown>) => {
    setBusy(true);
    setError("");
    try {
      const result = await responseJson<{ records?: Array<Record<string, unknown>> }>(
        await apiFetch(`${API_BASE}/contacts/${contactType}/${encodeURIComponent(String(row.id))}/history`),
      );
      setContactHistory({ name: String(row.name), records: result.records ?? [] });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load contact transaction history.");
    } finally {
      setBusy(false);
    }
  };

  const saveUser = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const id = typeof userEditor?.id === "string" ? userEditor.id : null;
    const payload = Object.fromEntries(form.entries());
    if (id && !payload.password) delete payload.password;
    setBusy(true);
    setError("");
    try {
      await responseJson(await apiFetch(`${API_BASE}/users${id ? `/${encodeURIComponent(id)}` : ""}`, {
        method: id ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }));
      setUserEditor(null);
      onToast(id ? "User updated" : "User created");
      await reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save user.");
    } finally {
      setBusy(false);
    }
  };

  const deactivateUser = async (row: Record<string, unknown>) => {
    if (!window.confirm(`Deactivate ${String(row.name)} and revoke their active sessions?`)) return;
    setBusy(true);
    setError("");
    try {
      await responseJson(await apiFetch(`${API_BASE}/users/${encodeURIComponent(String(row.id))}`, { method: "DELETE" }));
      onToast("User deactivated");
      await reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not deactivate this user.");
    } finally {
      setBusy(false);
    }
  };

  const saveBusiness = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const payload = Object.fromEntries(form.entries());
    setBusy(true);
    setError("");
    try {
      await responseJson(await apiFetch(`${API_BASE}/business/profile`, {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      }));
      setProfile({
        name: String(payload.name ?? ""), address: String(payload.address ?? ""),
        phone: String(payload.phone ?? ""), email: String(payload.email ?? ""), gstin: String(payload.gstin ?? ""),
      });
      onBusinessName(String(payload.name ?? ""));
      onToast("Business invoice details saved");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save business details.");
    } finally {
      setBusy(false);
    }
  };

  const uploadBusinessLogo = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      await responseJson(await apiFetch(`${API_BASE}/business/logo`, { method: "POST", body: form }));
      onToast("Business logo saved");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not upload business logo.");
    } finally {
      setBusy(false);
    }
  };

  const launchRazorpay = async () => {
    if (!invoice) return;
    setBusy(true);
    setError("");
    try {
      const order = await responseJson<{
        orderId: string; paymentId: string; amountPaise: number; keyId: string;
      }>(await apiFetch(`${API_BASE}/payments/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
        body: JSON.stringify({ invoiceId: invoice.invoice.id }),
      }));
      await loadRazorpayScript();
      const Razorpay = window.Razorpay;
      if (!Razorpay) throw new Error("Razorpay Checkout is unavailable after loading.");
      const checkout = new Razorpay({
        key: order.keyId,
        order_id: order.orderId,
        amount: order.amountPaise,
        currency: "INR",
        name: profile.name || "Kolte Business Hub",
        description: `Invoice ${String(invoice.invoice.invoice_number ?? "")}`,
        handler: async (result) => {
          try {
            await responseJson(await apiFetch(`${API_BASE}/payments/verify`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(result),
            }));
            onToast("Payment verified by the server");
            await loadInvoice(String(invoice.invoice.id));
            await reload();
          } catch (cause) {
            setError(cause instanceof Error ? cause.message : "Payment verification failed.");
          }
        },
      });
      checkout.open();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Razorpay checkout could not be started.");
    } finally {
      setBusy(false);
    }
  };

  const downloadInvoicePdf = async (invoiceData: InvoicePayload | null = invoice) => {
    if (!invoiceData) return;
    const { jsPDF } = await import("jspdf");
    const doc = new jsPDF();
    const data = invoiceData.invoice;
    const type = String(data.invoice_type) === "purchases" ? "PURCHASE BILL" : "TAX INVOICE";
    let y = 18;
    try {
      const logoResponse = await apiFetch(`${API_BASE}/business/logo`);
      if (logoResponse.ok) {
        const logoBlob = await logoResponse.blob();
        const bitmap = await createImageBitmap(logoBlob);
        const canvas = document.createElement("canvas");
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        canvas.getContext("2d")?.drawImage(bitmap, 0, 0);
        doc.addImage(canvas.toDataURL("image/png"), "PNG", 14, y, 24, 18);
        y += 22;
      }
    } catch {
      setError("Invoice PDF was created without the configured business logo.");
    }
    const text = (value: unknown) => String(value ?? "—").replace(/[^\x20-\x7E]/g, " ");
    const line = (value: string, size = 10) => {
      doc.setFontSize(size);
      const wrapped = doc.splitTextToSize(value, 180);
      if (y + wrapped.length * 5 > 275) {
        doc.addPage();
        y = 18;
      }
      doc.text(wrapped, 14, y);
      y += wrapped.length * 5 + 2;
    };
    line(text(data.business_name), 18);
    line(text(data.business_address));
    line([data.business_phone, data.business_email, data.business_gstin].filter(Boolean).map(text).join(" · "));
    y += 3;
    line(type, 14);
    line(`Invoice: ${text(data.invoice_number)}    Date: ${formatDate(data.invoice_date)}`);
    const contactName = data.invoice_type === "purchases" ? data.supplier_name : data.customer_name;
    const contactAddress = data.invoice_type === "purchases" ? data.supplier_address : data.customer_address;
    line(`Bill to: ${text(contactName)}`);
    line(text(contactAddress));
    y += 3;
    line("Item                          Qty       Rate          GST       Total", 10);
    doc.line(14, y - 2, 196, y - 2);
    for (const item of invoiceData.items) {
      line(`${text(item.product_name)}   ${text(item.quantity)} ${text(item.unit)}   INR ${(Number(item.unit_price_paise) / 100).toFixed(2)}   ${Number(item.gst_rate ?? 0)}%   INR ${(Number(item.total_paise) / 100).toFixed(2)}`);
    }
    y += 3;
    line(`Grand total: INR ${(Number(data.total_paise) / 100).toFixed(2)}`, 12);
    line(`Paid: INR ${(Number(data.paid_paise) / 100).toFixed(2)}    Due: INR ${(Number(data.balance_paise) / 100).toFixed(2)}`);
    line(`Payment status: ${text(data.status)}`);
    if (data.notes) line(`Notes: ${text(data.notes)}`);
    y = Math.max(y + 12, 250);
    if (y > 275) {
      doc.addPage();
      y = 25;
    }
    doc.line(135, y, 196, y);
    line("Authorized signature");
    doc.save(`${text(data.invoice_number).replace(/[^A-Za-z0-9_-]/g, "_") || "invoice"}.pdf`);
  };

  const addDraftLine = () => setDraft((current) => ({
    ...current,
    items: [...current.items, { productId: "", quantity: "1", unitPrice: "", discount: "0", gstRate: "0" }],
  }));
  const updateDraftLine = (index: number, patch: Partial<TransactionDraftLine>) => setDraft((current) => ({
    ...current,
    items: current.items.map((line, lineIndex) => lineIndex === index ? { ...line, ...patch } : line),
  }));
  const draftTotal = draft.items.reduce((total, item) => {
    const price = Math.round(Number(item.unitPrice || 0) * 100);
    const quantity = Number(item.quantity || 0);
    const discount = Math.round(Number(item.discount || 0) * 100);
    const taxable = Math.max(0, price * quantity - discount);
    return total + Math.round(taxable * (1 + Number(item.gstRate || 0) / 100));
  }, 0);
  const updateContactSelection = (value: string) => {
    setDraft((current) => ({ ...current, contactId: value }));
  };

  if (!token) return <div className="notice">Sign in to manage live business records. No sample transactions are displayed.</div>;
  return (
    <div className="business-module">
      {error && <div className="notice" role="alert">{error}</div>}
      {isTransactions ? (
        <>
          <div className="heading"><div><h1>{page} Management</h1><p>Post and review stock-linked business transactions.</p></div><button className="primary" onClick={openNewTransaction}>+ Add {page}</button></div>
          <section className="data-panel responsive-table"><table><thead><tr><th>Bill No.</th><th>Date</th><th>{page === "Sales" ? "Customer" : "Supplier"}</th><th>Total</th><th>Paid</th><th>Due</th><th>Status</th><th>Actions</th></tr></thead><tbody>
            {visibleRecords.length ? visibleRecords.map((row) => <tr key={String(row.id)}>
              <td>{String(row.invoice_number ?? "—")}</td><td>{formatDate(row.transaction_date)}</td><td>{String(row.contact_name ?? "—")}</td>
              <td>{formatRupees(Number(row.total_paise ?? 0))}</td><td>{formatRupees(Number(row.paid_total_paise ?? row.paid_paise ?? 0))}</td>
              <td>{formatRupees(Number(row.balance_paise ?? 0))}</td><td><span className={`product-status ${row.status === "void" ? "inactive" : "active"}`}>{String(row.payment_status ?? row.status ?? "—")}</span></td>
              <td><div className="record-actions"><button disabled={!row.invoice_id} onClick={() => void openInvoiceFromRow({ id: row.invoice_id })}>View bill</button><button disabled={row.status === "void"} onClick={() => void editTransaction(transactionType, String(row.id))}>Edit</button><button disabled={row.status === "void"} className="delete-action" onClick={() => void deleteInvoice({ id: row.invoice_id, invoice_number: row.invoice_number })}>Void</button></div></td>
            </tr>) : <tr><td className="empty-table" colSpan={8}>No {page.toLowerCase()} transactions found.</td></tr>}
          </tbody></table></section>
        </>
      ) : isContacts ? (
        <>
          <div className="heading"><div><h1>{page}</h1><p>Maintain contact details and transaction balances.</p></div><button className="primary" onClick={() => setContactEditor({})}>+ Add {page === "Customers" ? "Customer" : "Supplier"}</button></div>
          <section className="data-panel responsive-table"><table><thead><tr><th>Name</th><th>Phone</th><th>Email</th><th>GSTIN</th><th>{page === "Customers" ? "Total Sales" : "Total Purchases"}</th><th>Pending Balance</th><th>Actions</th></tr></thead><tbody>
            {visibleRecords.length ? visibleRecords.map((row) => <tr key={String(row.id)}>
              <td>{String(row.name)}</td><td>{String(row.phone ?? "—")}</td><td>{String(row.email ?? "—")}</td><td>{String(row.gstin ?? "—")}</td>
              <td>{formatRupees(Number(page === "Customers" ? row.total_sales_paise ?? 0 : row.total_purchases_paise ?? 0))}</td>
              <td>{formatRupees(Number(row.pending_balance_paise ?? 0))}</td>
              <td><div className="record-actions"><button onClick={() => void openContactHistory(row)}>History</button><button onClick={() => setContactEditor(row)}>Edit</button><button className="delete-action" onClick={() => void deleteContact(row)}>Delete</button></div></td>
            </tr>) : <tr><td className="empty-table" colSpan={7}>No {page.toLowerCase()} records found.</td></tr>}
          </tbody></table></section>
        </>
      ) : page === "Users" ? (
        <>
          <div className="heading"><div><h1>User Management</h1><p>Manage role-based business access. Deactivation revokes active sessions.</p></div><button className="primary" onClick={() => setUserEditor({})}>+ Add User</button></div>
          <section className="data-panel responsive-table"><table><thead><tr><th>Name</th><th>Email</th><th>Phone</th><th>Role</th><th>Status</th><th>Actions</th></tr></thead><tbody>
            {visibleRecords.length ? visibleRecords.map((row) => <tr key={String(row.id)}>
              <td>{String(row.name)}</td><td>{String(row.email)}</td><td>{String(row.phone ?? "—")}</td><td>{String(row.role)}</td>
              <td>{row.active ? "Active" : "Inactive"}</td><td><div className="record-actions"><button onClick={() => setUserEditor(row)}>Edit</button>{row.role !== "owner" && row.active ? <button className="delete-action" onClick={() => void deactivateUser(row)}>Deactivate</button> : null}</div></td>
            </tr>) : <tr><td className="empty-table" colSpan={6}>No users are available to manage.</td></tr>}
          </tbody></table></section>
        </>
      ) : page === "Invoices" ? (
        <>
          <div className="heading"><div><h1>Bills &amp; Invoices</h1><p>Business invoice history, preview, print, PDF and payments.</p></div></div>
          <form className="business-profile-form" onSubmit={saveBusiness}>
            <h2>Invoice business details</h2><div className="business-profile-grid">
              <label>Business name<input name="name" required maxLength={160} value={profile.name} onChange={(event) => setProfile({ ...profile, name: event.target.value })} /></label>
              <label>Phone<input name="phone" value={profile.phone} onChange={(event) => setProfile({ ...profile, phone: event.target.value })} /></label>
              <label>Email<input name="email" type="email" value={profile.email} onChange={(event) => setProfile({ ...profile, email: event.target.value })} /></label>
              <label>GSTIN<input name="gstin" value={profile.gstin} onChange={(event) => setProfile({ ...profile, gstin: event.target.value })} /></label>
              <label className="profile-address">Address<textarea name="address" rows={2} value={profile.address} onChange={(event) => setProfile({ ...profile, address: event.target.value })} /></label>
            </div><button className="primary" disabled={busy}>Save invoice details</button>
          </form>
          <form className="business-logo-form" onSubmit={uploadBusinessLogo}><label>Business logo (JPEG/PNG/WebP, up to 2 MB)<input name="logo" type="file" accept="image/jpeg,image/png,image/webp" required /></label><button disabled={busy}>Upload logo</button></form>
          <section className="data-panel responsive-table"><table><thead><tr><th>Invoice</th><th>Date</th><th>Type</th><th>Customer / Supplier</th><th>Total</th><th>Paid</th><th>Due</th><th>Status</th><th>Actions</th></tr></thead><tbody>
            {visibleRecords.length ? visibleRecords.map((row) => <tr key={String(row.id)}>
              <td>{String(row.invoice_number)}</td><td>{formatDate(row.invoice_date)}</td><td>{String(row.invoice_type)}</td><td>{String(row.contact_name ?? "—")}</td>
              <td>{formatRupees(Number(row.total_paise ?? 0))}</td><td>{formatRupees(Number(row.paid_paise ?? 0))}</td><td>{formatRupees(Number(row.balance_paise ?? 0))}</td>
              <td>{String(row.status)}</td><td><div className="record-actions">
                <button onClick={() => void openInvoiceFromRow(row)}>View</button><button onClick={() => void openInvoiceFromRow(row, true)}>Print</button>
                <button onClick={() => void loadInvoice(String(row.id)).then((result) => result ? downloadInvoicePdf(result) : undefined).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not generate invoice PDF."))}>PDF</button>
                {row.status !== "void" && <button onClick={() => setPaymentTarget(row)} disabled={Number(row.balance_paise ?? 0) <= 0}>Payment</button>}
                {row.status !== "void" && <button onClick={() => {
                  const type = row.invoice_type === "purchases" ? "purchases" : "sales";
                  const transactionId = type === "sales" ? row.sale_id : row.purchase_id;
                  if (transactionId) void editTransaction(type, String(transactionId));
                }}>Edit</button>}
                {row.status !== "void" && <button className="delete-action" onClick={() => void deleteInvoice(row)}>Delete</button>}
              </div></td>
            </tr>) : <tr><td className="empty-table" colSpan={9}>No invoices have been generated yet.</td></tr>}
          </tbody></table></section>
        </>
      ) : (
        <>
          <div className="heading"><div><h1>Payment History</h1><p>Manual business payments recorded against invoices.</p></div></div>
          <section className="data-panel responsive-table"><table><thead><tr><th>Invoice</th><th>Type</th><th>Date</th><th>Amount</th><th>Method</th><th>Reference</th></tr></thead><tbody>
            {visibleRecords.length ? visibleRecords.map((row) => <tr key={String(row.id)}><td>{String(row.invoice_number ?? "—")}</td><td>{String(row.transaction_type ?? "—")}</td><td>{formatDate(row.created_at)}</td><td>{formatRupees(Number(row.amount_paise ?? 0))}</td><td>{String(row.payment_method ?? "—")}</td><td>{String(row.reference ?? "—")}</td></tr>) : <tr><td className="empty-table" colSpan={6}>No recorded payments found.</td></tr>}
          </tbody></table></section>
        </>
      )}

      {editorType && <div className="overlay transaction-overlay"><form className="modal transaction-form" onSubmit={saveTransaction}>
        <div className="product-modal-heading"><div><h2>{editingId ? "Edit" : "Create"} {editorType === "sales" ? "Sales Invoice" : "Purchase Bill"}</h2><p>Stock and invoice records are saved atomically.</p></div><button type="button" onClick={() => setEditorType(null)}>×</button></div>
        <div className="business-profile-grid">
          <label>
            {editorType === "sales" ? "Customer" : "Supplier"}
            <select required value={draft.contactId} onChange={(event) => updateContactSelection(event.target.value)}>
              <option value="">Select contact</option>
              {contacts.map((contact) => <option key={String(contact.id)} value={String(contact.id)}>{String(contact.name)}</option>)}
            </select>
          </label>
          <label>{editorType === "sales" ? "Invoice number" : "Bill number"} (optional)<input maxLength={64} value={draft.invoiceNumber} onChange={(event) => setDraft({ ...draft, invoiceNumber: event.target.value })} /></label>
          <label>Date<input type="date" required value={draft.date} onChange={(event) => setDraft({ ...draft, date: event.target.value })} /></label>
          <label>Payment method<select value={draft.paymentMethod} onChange={(event) => setDraft({ ...draft, paymentMethod: event.target.value })}><option value="cash">Cash</option><option value="upi">UPI (manual)</option><option value="card">Card (manual)</option><option value="net-banking">Net banking</option><option value="other">Other</option></select></label>
          {editorType === "sales" && <label>Delivery status<select value={draft.deliveryStatus} onChange={(event) => setDraft({ ...draft, deliveryStatus: event.target.value })}><option value="pending">Pending</option><option value="packed">Packed</option><option value="shipped">Shipped</option><option value="delivered">Delivered</option><option value="cancelled">Cancelled</option></select></label>}
          <label>Billing address<textarea rows={2} value={draft.billingAddress} onChange={(event) => setDraft({ ...draft, billingAddress: event.target.value })} /></label>
          {editorType === "sales" && <label>Delivery address<textarea rows={2} value={draft.deliveryAddress} onChange={(event) => setDraft({ ...draft, deliveryAddress: event.target.value })} /></label>}
          <label>{editingId ? "Paid amount (fixed)" : "Paid amount"} (₹)<input type="number" min="0" step="0.01" value={draft.paidAmount} disabled={draft.paidPaise !== null} onChange={(event) => setDraft({ ...draft, paidAmount: event.target.value })} /></label>
          <label>Notes<textarea rows={2} value={draft.notes} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} /></label>
        </div>
        <div className="invoice-line-editor"><h3>Products</h3>{draft.items.map((item, index) => <div className="invoice-line-row" key={`line-${index}`}>
          <label>Product<select required value={item.productId} onChange={(event) => {
            const product = products.find((candidate) => candidate.id === event.target.value);
            const pricePaise = editorType === "sales"
              ? Number(product?.discount_price_paise ?? product?.unit_price_paise ?? 0)
              : Number(product?.purchase_price_paise || product?.unit_price_paise || 0);
            updateDraftLine(index, {
              productId: event.target.value,
              unitPrice: (pricePaise / 100).toFixed(2),
              gstRate: String(product?.gst_rate ?? 0),
            });
          }}><option value="">Select product</option>{products.map((product) => <option key={String(product.id)} value={String(product.id)}>{String(product.name)} · Stock {String(product.stock_quantity ?? "—")}</option>)}</select></label>
          <label>Qty<input required type="number" min="0.001" step="any" value={item.quantity} onChange={(event) => updateDraftLine(index, { quantity: event.target.value })} /></label>
          <label>Rate ₹<input required type="number" min="0" step="0.01" value={item.unitPrice} onChange={(event) => updateDraftLine(index, { unitPrice: event.target.value })} /></label>
          <label>Discount ₹<input type="number" min="0" step="0.01" value={item.discount} onChange={(event) => updateDraftLine(index, { discount: event.target.value })} /></label>
          <label>GST %<input type="number" min="0" max="100" step="0.01" value={item.gstRate} onChange={(event) => updateDraftLine(index, { gstRate: event.target.value })} /></label>
          <button type="button" aria-label="Remove line" disabled={draft.items.length === 1} onClick={() => setDraft((current) => ({ ...current, items: current.items.filter((_, lineIndex) => lineIndex !== index) }))}>×</button>
        </div>)}<button type="button" className="secondary-button" onClick={addDraftLine}>+ Add product line</button>
          <div className="transaction-total"><span>Calculated total incl. GST</span><strong>{formatRupees(draftTotal)}</strong></div>
        </div>
        {error && <div className="form-error" role="alert">{error}</div>}
        <div className="modal-actions"><button type="button" onClick={() => setEditorType(null)}>Cancel</button><button className="primary" disabled={busy}>{busy ? "Saving…" : editingId ? "Save Changes" : "Generate Bill"}</button></div>
      </form></div>}

      {contactEditor && <div className="overlay"><form className="modal contact-form" onSubmit={saveContact}>
        <h2>{contactEditor.id ? "Edit" : "Add"} {contactType === "customers" ? "Customer" : "Supplier"}</h2>
        <label>Name<input name="name" required maxLength={160} defaultValue={String(contactEditor.name ?? "")} /></label>
        <label>Mobile number<input name="phone" maxLength={40} defaultValue={String(contactEditor.phone ?? "")} /></label>
        <label>Email<input name="email" type="email" maxLength={254} defaultValue={String(contactEditor.email ?? "")} /></label>
        <label>GSTIN<input name="gstin" maxLength={32} defaultValue={String(contactEditor.gstin ?? "")} /></label>
        <label>Address<textarea name="address" rows={2} defaultValue={String(contactEditor.address ?? "")} /></label>
        <label>City<input name="city" defaultValue={String(contactEditor.city ?? "")} /></label><label>State<input name="state" defaultValue={String(contactEditor.state ?? "")} /></label>
        <div className="modal-actions"><button type="button" onClick={() => setContactEditor(null)}>Cancel</button><button className="primary" disabled={busy}>Save Contact</button></div>
      </form></div>}

      {contactHistory && <div className="overlay"><section className="modal contact-history-modal">
        <h2>Transaction history · {contactHistory.name}</h2>
        <div className="responsive-table"><table><thead><tr><th>Invoice</th><th>Date</th><th>Type</th><th>Total</th><th>Paid</th><th>Due</th><th>Status</th><th></th></tr></thead><tbody>
          {contactHistory.records.length ? contactHistory.records.map((row) => <tr key={String(row.id)}>
            <td>{String(row.invoice_number)}</td><td>{formatDate(row.invoice_date)}</td><td>{String(row.invoice_type)}</td>
            <td>{formatRupees(Number(row.total_paise ?? 0))}</td><td>{formatRupees(Number(row.paid_paise ?? 0))}</td>
            <td>{formatRupees(Number(row.balance_paise ?? 0))}</td><td>{String(row.status)}</td>
            <td><button onClick={() => void loadInvoice(String(row.id))}>View bill</button></td>
          </tr>) : <tr><td className="empty-table" colSpan={8}>No invoices recorded for this contact.</td></tr>}
        </tbody></table></div>
        <div className="modal-actions"><button className="primary" onClick={() => setContactHistory(null)}>Close</button></div>
      </section></div>}

      {userEditor && <div className="overlay"><form className="modal contact-form" onSubmit={saveUser}>
        <h2>{userEditor.id ? "Edit User" : "Add User"}</h2>
        <label>Full name<input name="name" required maxLength={160} defaultValue={String(userEditor.name ?? "")} /></label>
        <label>Email<input name="email" type="email" required maxLength={254} defaultValue={String(userEditor.email ?? "")} /></label>
        <label>Mobile number<input name="phone" maxLength={40} defaultValue={String(userEditor.phone ?? "")} /></label>
        <label>Role<select name="role" defaultValue={String(userEditor.role ?? "staff")}><option value="staff">Staff</option><option value="manager">Manager</option><option value="admin">Admin</option></select></label>
        {Boolean(userEditor.id) && <label>Status<select name="active" defaultValue={userEditor.active ? "true" : "false"}><option value="true">Active</option><option value="false">Inactive</option></select></label>}
        <label>{userEditor.id ? "New password (optional)" : "Temporary password"}<input name="password" type="password" minLength={12} maxLength={72} required={!userEditor.id} autoComplete="new-password" /></label>
        <div className="modal-actions"><button type="button" onClick={() => setUserEditor(null)}>Cancel</button><button className="primary" disabled={busy}>Save User</button></div>
      </form></div>}

      {paymentTarget && <div className="overlay"><form className="modal contact-form" onSubmit={recordPayment}>
        <h2>Record invoice payment</h2><p>Outstanding: {formatRupees(Number(paymentTarget.balance_paise ?? 0))}</p>
        <label>Amount (₹)<input name="amount" type="number" min="0.01" max={(Number(paymentTarget.balance_paise ?? 0) / 100).toFixed(2)} step="0.01" required /></label>
        <label>Method<select name="paymentMethod"><option value="cash">Cash</option><option value="upi">UPI (manual)</option><option value="card">Card (manual)</option><option value="net-banking">Net banking</option><option value="other">Other</option></select></label>
        <label>Reference<input name="reference" maxLength={120} /></label>
        <div className="modal-actions"><button type="button" onClick={() => setPaymentTarget(null)}>Cancel</button><button className="primary" disabled={busy}>Save Payment</button></div>
      </form></div>}

      {invoice && <div className="overlay invoice-overlay"><article className="invoice-preview">
        <div className="invoice-toolbar"><button onClick={() => setInvoice(null)}>Close</button><button onClick={() => void downloadInvoicePdf().catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not generate invoice PDF."))}>Download PDF</button><button onClick={() => window.print()}>Print Bill</button>
          {Number(invoice.invoice.balance_paise ?? 0) > 0 && invoice.invoice.status !== "void" && <button className="primary" onClick={() => void launchRazorpay()} disabled={busy}>Pay with Razorpay</button>}
          {Number(invoice.invoice.balance_paise ?? 0) > 0 && invoice.invoice.status !== "void" && <button onClick={() => setPaymentTarget(invoice.invoice)}>Record Payment</button>}
        </div>
        <div className="invoice-paper">
          <div className="invoice-business"><BusinessLogo /><div><h1>{String(invoice.invoice.business_name ?? "Business")}</h1><p>{String(invoice.invoice.business_address ?? "")}</p><p>{[invoice.invoice.business_phone, invoice.invoice.business_email, invoice.invoice.business_gstin].filter(Boolean).map(String).join(" · ")}</p></div></div>
          <div className="invoice-meta"><div><h2>{invoice.invoice.invoice_type === "purchases" ? "PURCHASE BILL" : "TAX INVOICE"}</h2><strong>{String(invoice.invoice.invoice_number)}</strong><span>{formatDate(invoice.invoice.invoice_date)}</span></div>
            <div><b>{invoice.invoice.invoice_type === "purchases" ? "Supplier" : "Customer"}</b><span>{String(invoice.invoice.invoice_type === "purchases" ? invoice.invoice.supplier_name ?? "—" : invoice.invoice.customer_name ?? "—")}</span><span>{String(invoice.invoice.invoice_type === "purchases" ? invoice.invoice.supplier_address ?? "—" : invoice.invoice.customer_address ?? "—")}</span></div>
          </div>
          {Boolean(invoice.invoice.delivery_address) && <p className="invoice-delivery"><b>Delivery address:</b> {String(invoice.invoice.delivery_address)}</p>}
          <div className="data-panel responsive-table"><table><thead><tr><th>Product</th><th>SKU</th><th>Qty</th><th>Rate</th><th>Discount</th><th>GST</th><th>Total</th></tr></thead><tbody>{invoice.items.map((item) => <tr key={String(item.id)}><td>{String(item.product_name)}</td><td>{String(item.sku ?? "—")}</td><td>{String(item.quantity)} {String(item.unit ?? "")}</td><td>{formatRupees(Number(item.unit_price_paise))}</td><td>{formatRupees(Number(item.discount_paise ?? 0))}</td><td>{Number(item.gst_rate ?? 0)}%</td><td>{formatRupees(Number(item.total_paise))}</td></tr>)}</tbody></table></div>
          <div className="invoice-totals"><p>Subtotal + GST total <strong>{formatRupees(Number(invoice.invoice.total_paise ?? 0))}</strong></p><p>Paid <strong>{formatRupees(Number(invoice.invoice.paid_paise ?? 0))}</strong></p><p>Due <strong>{formatRupees(Number(invoice.invoice.balance_paise ?? 0))}</strong></p><b>Status: {String(invoice.invoice.status)}</b></div>
          {Boolean(invoice.invoice.notes) && <p>Notes: {String(invoice.invoice.notes)}</p>}
          <div className="invoice-signature"><span>Customer / Supplier signature</span><span>Authorized signature</span></div>
        </div>
      </article></div>}
    </div>
  );
}

type RazorpayResult = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string };
type RazorpayOptions = {
  key: string; order_id: string; amount: number; currency: string; name: string; description: string;
  handler: (result: RazorpayResult) => void | Promise<void>;
};

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayOptions) => { open: () => void };
  }
}

function BusinessLogo() {
  const [source, setSource] = useState("");
  useEffect(() => {
    let active = true;
    let objectUrl = "";
    apiFetch(`${API_BASE}/business/logo`).then(async (response) => {
      if (!response.ok) return null;
      return response.blob();
    }).then((blob) => {
      if (!blob) return;
      objectUrl = URL.createObjectURL(blob);
      if (active) setSource(objectUrl);
      else URL.revokeObjectURL(objectUrl);
    }).catch(() => undefined);
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, []);
  return source ? <img className="invoice-logo" src={source} alt="Business logo" /> : null;
}

async function loadRazorpayScript() {
  if (window.Razorpay) return;
  await new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[src="https://checkout.razorpay.com/v1/checkout.js"]');
    const script = existing ?? document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => window.Razorpay ? resolve() : reject(new Error("Razorpay Checkout did not initialize."));
    script.onerror = () => reject(new Error("Razorpay Checkout could not be loaded."));
    if (!existing) document.head.appendChild(script);
  });
}

function getFirstProductImage(value: unknown) {
  if (typeof value !== "string") return null;
  try {
    const images: unknown = JSON.parse(value);
    return Array.isArray(images) && typeof images[0] === "string" ? images[0] : null;
  } catch {
    return null;
  }
}

function ProductImage({ imageKey, alt }: { imageKey: string | null; alt: string }) {
  const [source, setSource] = useState("");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    let objectUrl = "";
    setSource("");
    setFailed(false);
    if (!imageKey) return () => { active = false; };
    apiFetch(`${API_BASE}/products/images?key=${encodeURIComponent(imageKey)}`)
      .then(async (response) => {
        if (!response.ok) throw new Error("Image could not be loaded.");
        return response.blob();
      })
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob);
        if (active) setSource(objectUrl);
        else URL.revokeObjectURL(objectUrl);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [imageKey]);
  return source
    ? <img className="product-image" src={source} alt={alt} />
    : <span className="product-image-placeholder" aria-label={failed ? "Image unavailable" : "No product image"}>{failed ? "!" : "▧"}</span>;
}

function LocalImagePreview({ file }: { file: File }) {
  const [source, setSource] = useState("");
  useEffect(() => {
    const objectUrl = URL.createObjectURL(file);
    setSource(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);
  return source ? <img className="product-image" src={source} alt={file.name} /> : null;
}

function PublicHome({ token, onLogin, onDashboard }: { token: boolean; onLogin: () => void; onDashboard: () => void }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const features = [
    "Smart POS Billing", "Sales Management", "Purchase Management", "Inventory Management",
    "GST Invoicing", "Tally-Style Accounting", "Razorpay Payments", "QR Payments",
    "Business Reports",
  ];

  return (
    <div className="public-home">
      <header className="public-header">
        <a className="public-brand" href="#home" aria-label="Kolte Business Hub home"><span className="public-brand-mark">KB</span><span><b>KOLTE</b><strong>BUSINESS HUB</strong></span></a>
        <nav className={`public-nav${menuOpen ? " is-open" : ""}`} aria-label="Main navigation">
          <a href="#home" onClick={() => setMenuOpen(false)}>Home</a><a href="#features" onClick={() => setMenuOpen(false)}>Features</a><a href="#solutions" onClick={() => setMenuOpen(false)}>Solutions</a>
          <a href="#pricing" onClick={() => setMenuOpen(false)}>Pricing</a><a href="#about" onClick={() => setMenuOpen(false)}>About Us</a><a href="#contact" onClick={() => setMenuOpen(false)}>Contact Us</a>
        </nav>
        <div className="public-actions">
          <button className="public-login" onClick={onLogin}>Login</button>
          <button className="public-cta" onClick={token ? onDashboard : onLogin}>Get Started <span aria-hidden="true">→</span></button>
          <button className="public-menu-button" aria-label="Toggle main menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>☰</button>
        </div>
      </header>
      <main>
        <section className="public-hero" id="home">
          <div className="public-hero-copy">
            <span className="public-eyebrow"><span /> BUSINESS, SIMPLIFIED</span>
            <h1>Manage Your Entire Business <em>in One Place.</em></h1>
            <p>Smart Billing, GST Accounting, Inventory, POS and business reporting.</p>
            <div className="public-hero-actions"><button className="public-cta" onClick={token ? onDashboard : onLogin}>Get Started <span aria-hidden="true">→</span></button><a className="public-secondary" href="#features">Explore Features <span aria-hidden="true">↓</span></a></div>
            <div className="public-trust"><span>✓</span> One workspace for your business operations</div>
          </div>
          <div className="public-preview-wrap" aria-label="Dashboard preview">
            <div className="public-preview-window">
              <div className="preview-top"><span className="preview-logo">KB</span><b>Kolte Business Hub</b><span className="preview-dot" /></div>
              <div className="preview-welcome"><div><small>BUSINESS OVERVIEW</small><b>Your business at a glance</b></div><span className="preview-date">Live data</span></div>
              <div className="preview-stats"><div><small>Total Sales</small><b>—</b><span>Connect your business data</span></div><div><small>Inventory</small><b>—</b><span>Products and stock</span></div><div><small>Customers</small><b>—</b><span>Customer records</span></div></div>
              <div className="preview-panels"><div className="preview-chart"><b>Sales overview</b><div className="preview-chart-area"><span>Sales data will appear here</span></div></div><div className="preview-activity"><b>Recent activity</b><span>No activity to display</span><span className="preview-line" /><span className="preview-line short" /></div></div>
            </div>
            <div className="preview-caption"><span className="preview-caption-mark">✓</span><span><b>One connected workspace</b><small>Your data stays in your business account</small></span></div>
          </div>
        </section>
        <section className="public-section public-features" id="features">
          <div className="public-section-heading"><span className="public-eyebrow">BUILT FOR THE WAY YOU WORK</span><h2>Everything your business needs</h2><p>Connected tools for day-to-day operations, from billing to business reporting.</p></div>
          <div className="public-feature-grid">{features.map((feature, index) => <article className="public-feature-card" key={feature}><span className="feature-icon">{String(index + 1).padStart(2, "0")}</span><h3>{feature}</h3><span className="feature-rule" /></article>)}</div>
        </section>
        <section className="public-solutions" id="solutions"><div><span className="public-eyebrow">ONE SYSTEM, CONNECTED WORKFLOWS</span><h2>Spend less time switching. More time growing.</h2><p>Bring your store operations, business records and reports together in one place.</p></div><button className="public-cta" onClick={token ? onDashboard : onLogin}>Explore the workspace <span aria-hidden="true">→</span></button></section>
        <section className="public-pricing" id="pricing"><span className="public-eyebrow">SIMPLE, TRANSPARENT ACCESS</span><h2>Plans configured for your business</h2><p>Subscription options and pricing are set by the administrator. Contact us for current availability and pricing.</p><a className="public-secondary" href="#contact">Contact us about plans <span aria-hidden="true">→</span></a></section>
        <section className="public-about" id="about"><div><span className="public-eyebrow">ABOUT KOLTE</span><h2>Business tools, brought together.</h2></div><p>Kolte Business Hub brings billing, inventory, accounting and reporting into one unified workspace for your business.</p></section>
      </main>
      <footer className="public-footer" id="contact"><div className="public-footer-brand"><span className="public-brand-mark">KB</span><span><b>KOLTE BUSINESS HUB</b><small>By Kolte Group</small></span></div><div className="public-footer-links"><a href="#about">About</a><a href="#features">Features</a><a href="mailto:support@koltegroup.in">Contact</a><a href="mailto:support@koltegroup.in?subject=Privacy%20Policy">Privacy Policy</a><a href="mailto:support@koltegroup.in?subject=Terms%20and%20Conditions">Terms &amp; Conditions</a><a href="mailto:support@koltegroup.in">Support</a></div><small className="public-copyright">© Kolte Group · Business operations in one workspace</small></footer>
    </div>
  );
}
