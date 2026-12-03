import { OrderRecord } from "./csvParser";
import { clearManualPrices } from "./manualPrices";

const RECORDS_KEY = "vikatrade:csvRecords";
const META_KEY = "vikatrade:csvMeta";

export interface CsvStorageMeta {
  lastUploadAt: string;
  lastFileName: string;
  recordCount: number;
}

interface StoredOrderRecord extends Omit<OrderRecord, "placedTime" | "filledTime"> {
  placedTime: string;
  filledTime: string | null;
}

function serializeRecord(record: OrderRecord): StoredOrderRecord {
  const { placedTime, filledTime, ...rest } = record;
  return {
    ...rest,
    placedTime: placedTime.toISOString(),
    filledTime: filledTime?.toISOString() ?? null,
  };
}

function deserializeRecord(stored: StoredOrderRecord): OrderRecord {
  const { placedTime, filledTime, ...rest } = stored;
  return {
    ...rest,
    isMarketOrder: rest.isMarketOrder ?? rest.avgPrice === 0,
    placedTime: new Date(placedTime),
    filledTime: filledTime ? new Date(filledTime) : null,
  };
}

function recordKey(record: OrderRecord): string {
  if (record.dedupeKey) return record.dedupeKey;
  return `${record.rawSymbol}|${record.side}|${record.filledQty}/${record.totalQty}|${record.avgPrice}|${record.placedTime.toISOString()}`;
}

export function loadRecords(): OrderRecord[] {
  try {
    const raw = localStorage.getItem(RECORDS_KEY);
    if (!raw) return [];
    const stored = JSON.parse(raw) as StoredOrderRecord[];
    return stored.map(deserializeRecord);
  } catch {
    return [];
  }
}

export function loadMeta(): CsvStorageMeta | null {
  try {
    const raw = localStorage.getItem(META_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as CsvStorageMeta;
  } catch {
    return null;
  }
}

export function mergeRecords(
  existing: OrderRecord[],
  incoming: OrderRecord[]
): { merged: OrderRecord[]; added: number } {
  const byKey = new Map<string, OrderRecord>();
  for (const record of existing) {
    byKey.set(recordKey(record), record);
  }

  let added = 0;
  for (const record of incoming) {
    const key = recordKey(record);
    if (!byKey.has(key)) {
      byKey.set(key, record);
      added++;
    }
  }

  return { merged: Array.from(byKey.values()), added };
}

export function saveRecords(records: OrderRecord[], fileName: string): void {
  try {
    localStorage.setItem(RECORDS_KEY, JSON.stringify(records.map(serializeRecord)));
    const meta: CsvStorageMeta = {
      lastUploadAt: new Date().toISOString(),
      lastFileName: fileName,
      recordCount: records.length,
    };
    localStorage.setItem(META_KEY, JSON.stringify(meta));
  } catch {
    // ignore quota / private mode errors
  }
}

export function clearRecords(): void {
  try {
    localStorage.removeItem(RECORDS_KEY);
    localStorage.removeItem(META_KEY);
    clearManualPrices();
  } catch {
    // ignore
  }
}
