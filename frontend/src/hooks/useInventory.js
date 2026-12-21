import { useEffect, useState } from "react";
import { apiFetch, API_BASE } from "../services/api.js";

export default function useInventory({
  activePage,
  token,
  openSignIn,
  navigate,
  setError,
  setToast,
  setBusy,
  loadRecords,
  loadDashboard,
}) {
  const [productDialog, setProductDialog] = useState(null);
  const [productImageKeys, setProductImageKeys] = useState([]);
  const [productImageFiles, setProductImageFiles] = useState([]);
  const [productCategories, setProductCategories] = useState([]);
  const [productHistory, setProductHistory] = useState([]);
  const [productCategoryFilter, setProductCategoryFilter] = useState("all");
  const [productSort, setProductSort] = useState("name");

  useEffect(() => {
    if (activePage !== "Inventory" || !token) return;
    apiFetch(`${API_BASE}/categories`)
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? "Could not load product categories.");
        setProductCategories(result.records ?? []);
      })
      .catch((cause) => setError(cause instanceof Error ? cause.message : "Could not load product categories."));
  }, [activePage, token, setError]);

  const openProductForm = (product = null) => {
    if (!token) {
      openSignIn();
      return;
    }
    if (activePage !== "Inventory") navigate("Inventory");
    let images = [];
    if (product && typeof product.images_json === "string") {
      try {
        const parsed = JSON.parse(product.images_json);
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

  const openProductHistory = async (product) => {
    setError("");
    try {
      const response = await apiFetch(`${API_BASE}/products/${encodeURIComponent(String(product.id))}/stock-history`);
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Could not load stock history.");
      setProductHistory(body.records ?? []);
      setProductDialog({ kind: "history", product });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load stock history.");
    }
  };

  const saveProduct = async (event) => {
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
    let uploadedKeys = [];
    try {
      if (files.length) {
        const upload = new FormData();
        files.forEach((file) => upload.append("images", file));
        const uploadResponse = await apiFetch(`${API_BASE}/products/images`, { method: "POST", body: upload });
        const uploadBody = await uploadResponse.json();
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
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Could not save product.");
      const oldImages = dialog.product && typeof dialog.product.images_json === "string"
        ? JSON.parse(dialog.product.images_json) : [];
      const currentImages = [...productImageKeys, ...uploadedKeys];
      const removedImages = oldImages.filter((key) => !currentImages.includes(key));
      for (const key of removedImages) {
        const cleanup = await apiFetch(`${API_BASE}/products/images`, {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ key }),
        });
        if (!cleanup.ok && cleanup.status !== 409) setError("Product saved, but one removed image could not be cleaned up.");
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
          const cleanupResults = await Promise.all(uploadedKeys.map((key) => apiFetch(`${API_BASE}/products/images`, {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ key }),
          })));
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

  const saveStockAdjustment = async (event) => {
    event.preventDefault();
    if (!token || !productDialog || productDialog.kind !== "stock") return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const response = await apiFetch(`${API_BASE}/products/${encodeURIComponent(String(productDialog.product.id))}/stock-adjustments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          direction: form.get("direction"),
          quantity: form.get("quantity"),
          notes: form.get("notes"),
        }),
      });
      const body = await response.json();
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

  const deleteProduct = async (product) => {
    const name = String(product.name ?? "this product");
    if (!window.confirm(`Delete "${name}"? It will be deactivated so existing sales and stock history remain intact.`)) return;
    setError("");
    try {
      const response = await apiFetch(`${API_BASE}/products/${encodeURIComponent(String(product.id))}`, { method: "DELETE" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Could not delete product.");
      setToast("Product deactivated");
      await loadRecords("Inventory");
      await loadDashboard();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not delete product.");
    }
  };

  return {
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
  };
}
