import { apiFetch, API_BASE } from "./api.js";

export async function fetchTrialBalance() {
  const response = await apiFetch(`${API_BASE}/accounting/trial-balance`);
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? "Could not load the trial balance.");
  return result;
}
