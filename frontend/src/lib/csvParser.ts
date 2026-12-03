// Parse Webull Order Records CSV with multiline quoted fields and deduplication

export interface OrderRecord {
  symbol: string; // e.g. "QQQ"
  strike: number; // e.g. 726
  expiry: string; // e.g. "10 Jul 26"
  expiryDate: string; // YYYY-MM-DD parsed from expiry
  optionType: "CALL" | "PUT";
  side: "BUY" | "SELL";
  status: "Filled" | "Cancelled";
  filledQty: number;
  totalQty: number;
  avgPrice: number; // actual fill price
  placedTime: Date; // UTC for display conversion
  filledTime: Date | null; // UTC for display conversion
  tradingDate: string; // YYYY-MM-DD in US Eastern time (for grouping)
  rawSymbol: string;
  dedupeKey: string; // stable identity for merge/dedup across uploads
  isMarketOrder: boolean; // CSV had @market — fill price must be entered manually
}

export function getOrderDedupeKey(
  rawSymbol: string,
  side: string,
  qty: string,
  price: string,
  placedTime: string
): string {
  return `${rawSymbol}|${side}|${qty}|${price}|${placedTime}`;
}

export interface DailyPnL {
  date: string; // YYYY-MM-DD
  pnl: number;
  transactions: number;
  buys: number;
  sells: number;
  buyAmount: number;
  sellAmount: number;
}

export interface WeeklyPnL {
  weekStart: string; // YYYY-MM-DD (Monday)
  weekEnd: string;
  pnl: number;
  transactions: number;
  days: DailyPnL[];
}

export interface MonthlyPnL {
  month: string; // YYYY-MM
  label: string; // "Jun 2026"
  pnl: number;
  transactions: number;
  weeks: WeeklyPnL[];
  days: DailyPnL[];
}

function parseCSVWithQuotes(text: string): string[][] {
  const rows: string[][] = [];
  let i = 0;
  const len = text.length;

  // Skip BOM if present
  if (text.charCodeAt(0) === 0xfeff) i = 1;

  while (i < len) {
    const row: string[] = [];
    while (i < len) {
      let field = "";
      // Skip whitespace (but not newlines)
      while (i < len && text[i] === " ") i++;

      if (i >= len) break;

      if (text[i] === '"') {
        // Quoted field - can span multiple lines
        i++; // skip opening quote
        while (i < len) {
          if (text[i] === '"') {
            if (i + 1 < len && text[i + 1] === '"') {
              field += '"';
              i += 2;
            } else {
              i++; // skip closing quote
              break;
            }
          } else {
            field += text[i];
            i++;
          }
        }
      } else {
        // Unquoted field
        while (i < len && text[i] !== "," && text[i] !== "\r" && text[i] !== "\n") {
          field += text[i];
          i++;
        }
      }

      row.push(field.trim());

      if (i < len && text[i] === ",") {
        i++; // skip comma
      } else {
        break;
      }
    }

    // Skip line ending
    while (i < len && (text[i] === "\r" || text[i] === "\n")) i++;

    if (row.length > 1 || (row.length === 1 && row[0] !== "")) {
      rows.push(row);
    }
  }

  return rows;
}

function parseSymbol(raw: string): { symbol: string; strike: number; expiry: string; expiryDate: string; optionType: "CALL" | "PUT" } | null {
  // Format: "QQQ $726\n10 Jul 26 CALL 100" or "NET\nCloudflare Inc" (stock - skip)
  const lines = raw.split("\n").map((l) => l.trim());
  if (lines.length < 2) return null;

  const hasOption = lines[1].includes("CALL") || lines[1].includes("PUT");
  if (!hasOption) return null;

  // Parse first line: "QQQ $726"
  const symbolMatch = lines[0].match(/^(\w+)\s+\$(.+)$/);
  if (!symbolMatch) return null;

  const symbol = symbolMatch[1];
  const strike = parseFloat(symbolMatch[2]);

  // Parse second line: "10 Jul 26 CALL 100"
  const optionMatch = lines[1].match(/^(.+?)\s+(CALL|PUT)\s+\d+$/);
  if (!optionMatch) return null;

  const expiry = optionMatch[1];
  const optionType = optionMatch[2] as "CALL" | "PUT";

  // Parse expiry into YYYY-MM-DD
  const expiryDate = parseExpiryDate(expiry);

  return { symbol, strike, expiry, expiryDate, optionType };
}

const MONTH_MAP: Record<string, string> = {
  Jan: "01", Feb: "02", Mar: "03", Apr: "04", May: "05", Jun: "06",
  Jul: "07", Aug: "08", Sep: "09", Oct: "10", Nov: "11", Dec: "12",
};

function parseExpiryDate(expiry: string): string {
  // Format: "10 Jul 26" → "2026-07-10"
  const parts = expiry.trim().split(/\s+/);
  if (parts.length !== 3) return "";
  const [dayStr, monthStr, yearStr] = parts;
  const month = MONTH_MAP[monthStr] || "01";
  const year = `20${yearStr}`;
  const day = dayStr.padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parsePrice(raw: string): { price: number; isMarket: boolean } {
  const lines = raw.split("\n").map((l) => l.trim()).filter((l) => l !== "");
  const firstLine = lines[0]?.toLowerCase() ?? "";

  // Webull market orders: "@MARKET" with no fill price line
  if (firstLine === "@market") {
    return { price: 0, isMarket: true };
  }

  // Limit orders: "@1.36\n1.36" — second line is the actual fill price
  if (lines.length >= 2 && lines[1] !== "-") {
    const price = parseFloat(lines[1]);
    if (!isNaN(price)) return { price, isMarket: false };
  }

  const match = lines[0]?.match(/@([\d.]+)/);
  if (match) {
    const price = parseFloat(match[1]);
    return { price: isNaN(price) ? 0 : price, isMarket: false };
  }

  return { price: 0, isMarket: false };
}

function parseQty(raw: string): { filled: number; total: number } {
  const match = raw.match(/(\d+)\/(\d+)/);
  if (!match) return { filled: 0, total: 0 };
  return { filled: parseInt(match[1]), total: parseInt(match[2]) };
}

function parseDate(raw: string): { utc: Date; usDate: string } | null {
  if (!raw || raw.trim() === "") return null;
  // Format: "2026/07/10 15:58:15 EDT"
  const isEST = /\s+EST$/.test(raw.trim());
  const cleaned = raw.replace(/\s+EDT$/, "").replace(/\s+EST$/, "").trim();

  // Parse components manually to avoid browser timezone interference
  const match = cleaned.match(/^(\d{4})\/(\d{2})\/(\d{2})\s+(\d{2}):(\d{2}):(\d{2})$/);
  if (!match) return null;

  const [, yearStr, monthStr, dayStr, hourStr, minStr, secStr] = match;
  const year = parseInt(yearStr);
  const month = parseInt(monthStr);
  const day = parseInt(dayStr);
  const hour = parseInt(hourStr);
  const min = parseInt(minStr);
  const sec = parseInt(secStr);

  // US Eastern date for grouping (trading day) - directly from parsed string
  const usDate = `${yearStr}-${monthStr}-${dayStr}`;

  // Convert US Eastern to UTC: EDT = UTC-4, EST = UTC-5
  const offsetHours = isEST ? 5 : 4;
  const utc = new Date(Date.UTC(year, month - 1, day, hour + offsetHours, min, sec));

  return { utc, usDate };
}

export function parseOrderCSV(csvText: string): OrderRecord[] {
  const rows = parseCSVWithQuotes(csvText);
  if (rows.length < 2) return [];

  // Skip header row
  const dataRows = rows.slice(1);
  const records: OrderRecord[] = [];
  const seen = new Set<string>();

  for (const row of dataRows) {
    if (row.length < 8) continue;

    const [rawSymbol, side, status, qty, priceRaw, , placedTime, filledTime] = row;

    // Only filled options orders
    if (status !== "Filled") continue;
    const parsed = parseSymbol(rawSymbol);
    if (!parsed) continue; // Skip stocks

    // Deduplicate - every row appears twice
    const dedupeKey = getOrderDedupeKey(rawSymbol, side, qty, priceRaw, placedTime);
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    const { filled, total } = parseQty(qty);
    if (filled === 0) continue;

    const { price: avgPrice, isMarket } = parsePrice(priceRaw);
    const placedParsed = parseDate(placedTime);
    const filledParsed = parseDate(filledTime);
    if (!placedParsed) continue;

    records.push({
      symbol: parsed.symbol,
      strike: parsed.strike,
      expiry: parsed.expiry,
      expiryDate: parsed.expiryDate,
      optionType: parsed.optionType,
      side: side as "BUY" | "SELL",
      status: "Filled",
      filledQty: filled,
      totalQty: total,
      avgPrice,
      placedTime: placedParsed.utc,
      filledTime: filledParsed?.utc ?? null,
      tradingDate: filledParsed?.usDate ?? placedParsed.usDate,
      rawSymbol,
      dedupeKey,
      isMarketOrder: isMarket,
    });
  }

  return records;
}

function getDateString(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getMondayOfWeek(dateStr: string): string {
  const d = new Date(dateStr + "T12:00:00");
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day; // Monday = 1
  d.setDate(d.getDate() + diff);
  return getDateString(d);
}

function getFridayOfWeek(mondayStr: string): string {
  const d = new Date(mondayStr + "T12:00:00");
  d.setDate(d.getDate() + 4);
  return getDateString(d);
}

export function calculateDailyPnL(records: OrderRecord[]): DailyPnL[] {
  const dailyMap = new Map<string, DailyPnL>();

  // Commission per contract (both buy and sell)
  const COMMISSION_PER_CONTRACT = 0.65;

  // FIFO matching: group buys by contract, match sells against earliest buys
  // Contract key: symbol + strike + expiry + optionType
  const buyQueues = new Map<string, { qty: number; price: number }[]>();

  // Sort records by fill time to process in chronological order
  const sorted = [...records].sort((a, b) => {
    const aTime = a.filledTime?.getTime() || a.placedTime.getTime();
    const bTime = b.filledTime?.getTime() || b.placedTime.getTime();
    return aTime - bTime;
  });

  for (const r of sorted) {
    const contractKey = `${r.symbol}|${r.strike}|${r.expiry}|${r.optionType}`;
    const date = r.tradingDate;

    // Ensure day entry exists
    if (!dailyMap.has(date)) {
      dailyMap.set(date, { date, pnl: 0, transactions: 0, buys: 0, sells: 0, buyAmount: 0, sellAmount: 0 });
    }
    const day = dailyMap.get(date)!;
    day.transactions++;

    const amount = r.avgPrice * r.filledQty * 100;
    const commission = COMMISSION_PER_CONTRACT * r.filledQty;

    if (r.side === "BUY") {
      // Add to buy queue for this contract (cost includes commission)
      if (!buyQueues.has(contractKey)) buyQueues.set(contractKey, []);
      buyQueues.get(contractKey)!.push({ qty: r.filledQty, price: r.avgPrice, commission: COMMISSION_PER_CONTRACT } as any);
      day.buys++;
      day.buyAmount += amount + commission;
      // Commission on buy is deducted from P&L on the sell date (baked into cost)
    } else {
      // SELL: match against buy queue (FIFO) to calculate realized P&L
      day.sells++;
      day.sellAmount += amount;

      let remainingQty = r.filledQty;
      const queue = buyQueues.get(contractKey) || [];

      while (remainingQty > 0 && queue.length > 0) {
        const oldest = queue[0];
        const matched = Math.min(remainingQty, oldest.qty);

        // Realized P&L = (sell price - buy price) * matched qty * 100 - commissions
        // Commission: buy side + sell side = $0.65 * matched * 2
        const realizedPnL = (r.avgPrice - oldest.price) * matched * 100 - (COMMISSION_PER_CONTRACT * matched * 2);
        day.pnl += realizedPnL;

        oldest.qty -= matched;
        remainingQty -= matched;

        if (oldest.qty === 0) queue.shift();
      }

      // If no matching buys found (e.g. short selling or data gap),
      // treat full sell amount minus commission as P&L (best effort)
      if (remainingQty > 0) {
        day.pnl += r.avgPrice * remainingQty * 100 - (COMMISSION_PER_CONTRACT * remainingQty);
      }
    }
  }

  // Handle expired options: unmatched buys where expiry date has passed = total loss
  // Attribute the loss to the expiry date
  for (const [contractKey, queue] of buyQueues) {
    for (const lot of queue) {
      if (lot.qty === 0) continue;
      // Extract expiry date from the contract key
      // Contract key format: symbol|strike|expiry|optionType
      const parts = contractKey.split("|");
      const expiryStr = parts[2]; // e.g. "10 Jul 26"
      const expiryDate = parseExpiryDate(expiryStr);
      if (!expiryDate) continue;

      // Only count as expired if expiry date has passed (or is today)
      const today = new Date().toISOString().split("T")[0];
      if (expiryDate > today) continue; // Still active, not expired

      // Loss = full cost of the unmatched buy + buy commission
      const loss = -(lot.price * lot.qty * 100) - (COMMISSION_PER_CONTRACT * lot.qty);
      if (!dailyMap.has(expiryDate)) {
        dailyMap.set(expiryDate, { date: expiryDate, pnl: 0, transactions: 0, buys: 0, sells: 0, buyAmount: 0, sellAmount: 0 });
      }
      const day = dailyMap.get(expiryDate)!;
      day.pnl += loss;
      day.transactions++;
      lot.qty = 0; // Mark as processed
    }
  }

  return Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date));
}

export function calculateWeeklyPnL(dailyData: DailyPnL[]): WeeklyPnL[] {
  const weekMap = new Map<string, WeeklyPnL>();

  for (const day of dailyData) {
    const monday = getMondayOfWeek(day.date);
    let week = weekMap.get(monday);
    if (!week) {
      week = {
        weekStart: monday,
        weekEnd: getFridayOfWeek(monday),
        pnl: 0,
        transactions: 0,
        days: [],
      };
      weekMap.set(monday, week);
    }
    week.pnl += day.pnl;
    week.transactions += day.transactions;
    week.days.push(day);
  }

  return Array.from(weekMap.values()).sort((a, b) => a.weekStart.localeCompare(b.weekStart));
}

export function calculateMonthlyPnL(dailyData: DailyPnL[]): MonthlyPnL[] {
  const monthMap = new Map<string, MonthlyPnL>();
  const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  for (const day of dailyData) {
    const monthKey = day.date.substring(0, 7); // YYYY-MM
    let month = monthMap.get(monthKey);
    if (!month) {
      const d = new Date(day.date + "T12:00:00");
      month = {
        month: monthKey,
        label: `${monthNames[d.getMonth()]} ${d.getFullYear()}`,
        pnl: 0,
        transactions: 0,
        weeks: [],
        days: [],
      };
      monthMap.set(monthKey, month);
    }
    month.pnl += day.pnl;
    month.transactions += day.transactions;
    month.days.push(day);
  }

  // Add weekly breakdowns to months
  const weeklyData = calculateWeeklyPnL(dailyData);
  for (const week of weeklyData) {
    const monthKey = week.weekStart.substring(0, 7);
    const month = monthMap.get(monthKey);
    if (month) {
      month.weeks.push(week);
    }
  }

  return Array.from(monthMap.values()).sort((a, b) => a.month.localeCompare(b.month));
}

export type ManualPrices = Record<string, number>;

export function getEffectivePrice(record: OrderRecord, manualPrices: ManualPrices): number {
  const override = manualPrices[record.dedupeKey];
  if (override !== undefined) return override;
  return record.avgPrice;
}

export function needsManualPrice(record: OrderRecord, manualPrices: ManualPrices): boolean {
  if (manualPrices[record.dedupeKey] !== undefined) return false;
  return record.isMarketOrder || record.avgPrice === 0;
}

export function applyManualPrices(records: OrderRecord[], manualPrices: ManualPrices): OrderRecord[] {
  return records.map((record) => {
    const override = manualPrices[record.dedupeKey];
    if (override === undefined) return record;
    return { ...record, avgPrice: override };
  });
}

export function countUnresolvedMarketOrders(records: OrderRecord[], manualPrices: ManualPrices): number {
  return records.filter((record) => needsManualPrice(record, manualPrices)).length;
}
