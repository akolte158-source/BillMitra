import { useEffect, useState } from "react";
import { apiFetch, API_BASE } from "../../services/api.js";

export function getFirstProductImage(value) {
  if (typeof value !== "string") return null;
  try {
    const images = JSON.parse(value);
    return Array.isArray(images) && typeof images[0] === "string" ? images[0] : null;
  } catch {
    return null;
  }
}

export function ProductImage({ imageKey, alt }) {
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

export function LocalImagePreview({ file }) {
  const [source, setSource] = useState("");

  useEffect(() => {
    const objectUrl = URL.createObjectURL(file);
    setSource(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);

  return source ? <img className="product-image" src={source} alt={file.name} /> : null;
}
