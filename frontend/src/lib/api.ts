const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export async function fetchApi<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...options?.headers,
    },
  });

  if (!res.ok) {
    throw new Error(`API error: ${res.status} ${res.statusText}`);
  }

  return res.json();
}

// Account endpoints
export const api = {
  getAccounts: () => fetchApi<any[]>("/api/account/list"),
  getBalance: (accountId: string) => fetchApi<any>(`/api/account/balance/${accountId}`),
  getPositions: (accountId: string) => fetchApi<any>(`/api/account/positions/${accountId}`),
  takeSnapshot: (accountId: string) =>
    fetchApi<any>(`/api/account/snapshot/${accountId}`, { method: "POST" }),
  getPerformance: () => fetchApi<any>("/api/account/performance"),

  // Trade endpoints
  getOrderHistory: (accountId: string) => fetchApi<any>(`/api/trades/history/${accountId}`),
  syncTrades: (accountId: string) =>
    fetchApi<any>(`/api/trades/sync/${accountId}`, { method: "POST" }),
  getClosedTrades: () => fetchApi<any[]>("/api/trades/closed"),
  getTradeSummary: () => fetchApi<any>("/api/trades/summary"),

  // Health
  health: () => fetchApi<any>("/api/health"),
};
