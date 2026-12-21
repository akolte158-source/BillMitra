import { useEffect, useRef, useState } from "react";
import { apiFetch, API_BASE } from "../services/api.js";
import { formatRupees } from "../utils/format.js";

export default function usePos({ activePage, token, openSignIn, setError, setToast, setBusy, loadDashboard }) {
  const [productOptions, setProductOptions] = useState([]);
  const [posProduct, setPosProduct] = useState("");
  const [posQuantity, setPosQuantity] = useState(1);
  const [scannerOpen, setScannerOpen] = useState(false);
  const videoRef = useRef(null);
  const cameraRef = useRef(null);

  useEffect(() => {
    if (activePage !== "POS (Billing)" || !token) return;
    apiFetch(`${API_BASE}/products`)
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? "Could not load products.");
        setProductOptions((result.records ?? []).filter((product) => product.active === 1 || product.active === true));
      })
      .catch((cause) => setError(cause instanceof Error ? cause.message : "Could not load products."));
  }, [activePage, token, setError]);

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
      await new Promise((resolve) => window.requestAnimationFrame(() => resolve()));
      if (!videoRef.current) throw new Error("Camera preview could not be initialized.");
      videoRef.current.srcObject = stream;
      await videoRef.current.play();
      const detector = new window.BarcodeDetector({
        formats: ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "qr_code"],
      });
      const scan = async () => {
        if (!cameraRef.current || !videoRef.current) return;
        let result;
        try {
          [result] = await detector.detect(videoRef.current);
        } catch (cause) {
          stopBarcodeScanner();
          setError(cause instanceof Error ? `Barcode scan failed: ${cause.message}` : "Barcode scan failed.");
          return;
        }
        if (result) {
          const product = productOptions.find((item) =>
            [item.sku, item.barcode].some((code) => String(code ?? "").toLowerCase() === result.rawValue.toLowerCase()));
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

  const checkout = async () => {
    if (!token) return openSignIn();
    const product = productOptions.find((item) => item.id === posProduct);
    if (!product || !Number.isInteger(posQuantity) || posQuantity < 1) {
      setError("Choose a product and valid quantity.");
      return;
    }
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
      const body = await response.json();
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

  return {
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
  };
}
