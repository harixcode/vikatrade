import { ManualPrices } from "./csvParser";

const MANUAL_PRICES_KEY = "vikatrade:manualPrices";

export function loadManualPrices(): ManualPrices {
  try {
    const raw = localStorage.getItem(MANUAL_PRICES_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as ManualPrices;
  } catch {
    return {};
  }
}

export function saveManualPrice(dedupeKey: string, price: number): ManualPrices {
  const prices = loadManualPrices();
  prices[dedupeKey] = price;
  try {
    localStorage.setItem(MANUAL_PRICES_KEY, JSON.stringify(prices));
  } catch {
    // ignore quota / private mode errors
  }
  return prices;
}

export function clearManualPrices(): void {
  try {
    localStorage.removeItem(MANUAL_PRICES_KEY);
  } catch {
    // ignore
  }
}
