const API_BASE = (import.meta.env.VITE_API_BASE_URL || "/api").replace(/\/+$/, "");

export function apiFetch(path, init = {}) {
  const value = String(path);
  const url = /^https?:\/\//i.test(value) || value.startsWith(API_BASE) || value.startsWith("/api/")
    ? value
    : `${API_BASE}/${value.replace(/^\/+/, "")}`;
  return fetch(url, { ...init, credentials: "include" });
}

export { API_BASE };
