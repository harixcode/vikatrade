"use client";

import { useState, useMemo } from "react";
import {
  DailyPnL,
  ManualPrices,
  MonthlyPnL,
  OrderRecord,
  applyManualPrices,
  calculateDailyPnL,
  calculateMonthlyPnL,
  calculateWeeklyPnL,
  countUnresolvedMarketOrders,
  needsManualPrice,
  WeeklyPnL,
} from "../lib/csvParser";

function formatCurrency(n: number): string {
  const abs = Math.abs(n);
  const formatted = abs >= 1000 ? abs.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : abs.toFixed(2);
  return n < 0 ? `-$${formatted}` : `$${formatted}`;
}

function pnlColor(n: number): string {
  if (n > 0) return "text-green-600 dark:text-green-400";
  if (n < 0) return "text-red-600 dark:text-red-400";
  return "text-gray-500 dark:text-gray-400";
}

function pnlBg(n: number): string {
  if (n > 0) return "bg-green-50 border-green-200 dark:bg-green-900/30 dark:border-green-800/50";
  if (n < 0) return "bg-red-50 border-red-200 dark:bg-red-900/30 dark:border-red-800/50";
  return "bg-stone-200 border-stone-300 dark:bg-gray-800/30 dark:border-gray-700/50";
}

type ViewMode = "calendar" | "weekly" | "monthly";

export default function PnLCalendar({
  records,
  manualPrices = {},
  onSetManualPrice,
}: {
  records: OrderRecord[];
  manualPrices?: ManualPrices;
  onSetManualPrice?: (dedupeKey: string, price: number) => void;
}) {
  const [viewMode, setViewMode] = useState<ViewMode>("calendar");
  const [selectedMonth, setSelectedMonth] = useState<string | null>(null);
  const [selectedDay, setSelectedDay] = useState<DailyPnL | null>(null);

  const resolvedRecords = useMemo(() => applyManualPrices(records, manualPrices), [records, manualPrices]);
  const unresolvedMarketCount = useMemo(
    () => countUnresolvedMarketOrders(records, manualPrices),
    [records, manualPrices]
  );

  const dailyData = useMemo(() => calculateDailyPnL(resolvedRecords), [resolvedRecords]);
  const weeklyData = useMemo(() => calculateWeeklyPnL(dailyData), [dailyData]);
  const monthlyData = useMemo(() => calculateMonthlyPnL(dailyData), [dailyData]);

  const totalPnL = useMemo(() => dailyData.reduce((sum, d) => sum + d.pnl, 0), [dailyData]);
  const totalTrades = useMemo(() => dailyData.reduce((sum, d) => sum + d.transactions, 0), [dailyData]);
  const winDays = useMemo(() => dailyData.filter((d) => d.pnl > 0).length, [dailyData]);
  const lossDays = useMemo(() => dailyData.filter((d) => d.pnl < 0).length, [dailyData]);

  // Default to latest month
  const activeMonth = selectedMonth || (monthlyData.length > 0 ? monthlyData[monthlyData.length - 1].month : "");
  const activeMonthData = monthlyData.find((m) => m.month === activeMonth);

  // Summary cards: show selected month stats in calendar view, otherwise all-time
  const isMonthFiltered = viewMode === "calendar" && !!selectedMonth && !!activeMonthData;
  const displayPnL = isMonthFiltered ? activeMonthData!.pnl : totalPnL;
  const displayTrades = isMonthFiltered ? activeMonthData!.transactions : totalTrades;
  const displayDays = isMonthFiltered ? activeMonthData!.days.length : dailyData.length;
  const displayWinDays = isMonthFiltered ? activeMonthData!.days.filter((d) => d.pnl > 0).length : winDays;
  const displayLossDays = isMonthFiltered ? activeMonthData!.days.filter((d) => d.pnl < 0).length : lossDays;

  const dayTradesForSelected = useMemo(() => {
    if (!selectedDay) return [];
    return resolvedRecords.filter((r) => r.tradingDate === selectedDay.date);
  }, [selectedDay, resolvedRecords]);

  return (
    <div className="space-y-6">
      {unresolvedMarketCount > 0 && (
        <div className="rounded-lg border border-yellow-300 bg-yellow-50 px-4 py-3 text-sm text-yellow-900 dark:border-yellow-800 dark:bg-yellow-900/20 dark:text-yellow-200">
          {unresolvedMarketCount} market order{unresolvedMarketCount === 1 ? "" : "s"} missing fill price
          — open a day and enter the actual fill price to fix P&L.
        </div>
      )}
      {/* Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <SummaryCard label={isMonthFiltered ? `P&L (${activeMonthData!.label})` : "Total P&L"} value={formatCurrency(displayPnL)} color={pnlColor(displayPnL)} />
        <SummaryCard label="Transactions" value={String(displayTrades)} color="text-blue-400" />
        <SummaryCard label="Trading Days" value={String(displayDays)} color="text-purple-400" />
        <SummaryCard label="Win Days" value={String(displayWinDays)} color="text-green-400" />
        <SummaryCard label="Loss Days" value={String(displayLossDays)} color="text-red-400" />
      </div>

      {/* View Toggle */}
      <div className="flex items-center gap-2">
        {(["calendar", "weekly", "monthly"] as ViewMode[]).map((mode) => (
          <button
            key={mode}
            onClick={() => setViewMode(mode)}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
              viewMode === mode
                ? "bg-blue-600 text-white"
                : "bg-gray-200 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-300 dark:hover:bg-gray-700"
            }`}
          >
            {mode.charAt(0).toUpperCase() + mode.slice(1)}
          </button>
        ))}
      </div>

      {viewMode === "calendar" && (
        <CalendarView
          monthlyData={monthlyData}
          activeMonth={activeMonth}
          activeMonthData={activeMonthData}
          onSelectMonth={setSelectedMonth}
          onSelectDay={setSelectedDay}
          selectedDay={selectedDay}
        />
      )}

      {viewMode === "weekly" && <WeeklyView weeklyData={weeklyData} onSelectDay={setSelectedDay} />}

      {viewMode === "monthly" && <MonthlyView monthlyData={monthlyData} />}

      {/* Day Detail Modal */}
      {selectedDay && (
        <DayDetail
          day={selectedDay}
          trades={dayTradesForSelected}
          allRecords={resolvedRecords}
          manualPrices={manualPrices}
          onSetManualPrice={onSetManualPrice}
          onClose={() => setSelectedDay(null)}
        />
      )}
    </div>
  );
}

function SummaryCard({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div className="bg-stone-50 dark:bg-gray-800/50 border border-stone-200 dark:border-gray-700/50 rounded-xl p-4">
      <div className="text-xs text-gray-500 dark:text-gray-400 uppercase tracking-wide">{label}</div>
      <div className={`text-xl font-bold mt-1 ${color}`}>{value}</div>
    </div>
  );
}

function CalendarView({
  monthlyData,
  activeMonth,
  activeMonthData,
  onSelectMonth,
  onSelectDay,
  selectedDay,
}: {
  monthlyData: MonthlyPnL[];
  activeMonth: string;
  activeMonthData: MonthlyPnL | undefined;
  onSelectMonth: (m: string) => void;
  onSelectDay: (d: DailyPnL) => void;
  selectedDay: DailyPnL | null;
}) {
  if (!activeMonthData) return null;

  // Build calendar grid
  const year = parseInt(activeMonth.split("-")[0]);
  const month = parseInt(activeMonth.split("-")[1]) - 1;
  const firstDay = new Date(year, month, 1);
  const lastDay = new Date(year, month + 1, 0);
  const startDow = firstDay.getDay(); // 0=Sun
  const daysInMonth = lastDay.getDate();

  const dayMap = new Map<number, DailyPnL>();
  for (const d of activeMonthData.days) {
    const dayNum = parseInt(d.date.split("-")[2]);
    dayMap.set(dayNum, d);
  }

  const cells: (number | null)[] = [];
  for (let i = 0; i < startDow; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);

  return (
    <div className="space-y-4">
      {/* Month Tabs */}
      <div className="flex gap-2 flex-wrap">
        {monthlyData.map((m) => (
          <button
            key={m.month}
            onClick={() => onSelectMonth(m.month)}
            className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
              activeMonth === m.month
                ? "bg-blue-600 text-white"
                : "bg-gray-200 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-300 dark:hover:bg-gray-700"
            }`}
          >
            {m.label}
            <span className={`ml-2 text-xs ${pnlColor(m.pnl)}`}>{formatCurrency(m.pnl)}</span>
          </button>
        ))}
      </div>

      {/* Calendar Grid */}
      <div className="bg-stone-200/60 dark:bg-gray-900/50 border border-stone-300/60 dark:border-gray-700/50 rounded-xl p-4">
        <div className="grid grid-cols-7 gap-2">
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
            <div key={d} className="text-center text-sm text-gray-400 dark:text-gray-500 font-medium py-2">
              {d}
            </div>
          ))}
          {cells.map((dayNum, i) => {
            if (dayNum === null) return <div key={`empty-${i}`} className="p-2" />;
            const dayData = dayMap.get(dayNum);
            const isSelected = selectedDay?.date === dayData?.date;

            return (
              <div
                key={dayNum}
                onClick={() => dayData && onSelectDay(dayData)}
                className={`p-3 rounded-lg border text-center min-h-[100px] transition-all ${
                  dayData
                    ? `${pnlBg(dayData.pnl)} cursor-pointer hover:opacity-80 ${isSelected ? "ring-2 ring-blue-500" : ""}`
                    : "border-transparent"
                }`}
              >
                <div className="text-sm text-gray-500 dark:text-gray-400">{dayNum}</div>
                {dayData && (
                  <>
                    <div className={`text-base font-bold mt-1.5 ${pnlColor(dayData.pnl)}`}>
                      {formatCurrency(dayData.pnl)}
                    </div>
                    <div className="text-xs text-gray-400 dark:text-gray-500 mt-1">{dayData.transactions} transactions</div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function WeeklyView({ weeklyData, onSelectDay }: { weeklyData: WeeklyPnL[]; onSelectDay: (d: DailyPnL) => void }) {
  // Show most recent first
  const reversed = [...weeklyData].reverse();

  return (
    <div className="space-y-3">
      {reversed.map((week) => {
        const startLabel = formatDateLabel(week.weekStart);
        const endLabel = formatDateLabel(week.weekEnd);

        return (
          <div key={week.weekStart} className={`rounded-xl border p-4 ${pnlBg(week.pnl)}`}>
            <div className="flex items-center justify-between mb-3">
              <div>
                <span className="text-sm text-gray-700 dark:text-gray-300 font-medium">
                  {startLabel} — {endLabel}
                </span>
              </div>
              <div className="text-right">
                <div className={`text-lg font-bold ${pnlColor(week.pnl)}`}>{formatCurrency(week.pnl)}</div>
                <div className="text-xs text-gray-400 dark:text-gray-500">{week.transactions} transactions</div>
              </div>
            </div>
            <div className="grid grid-cols-5 gap-2">
              {["Mon", "Tue", "Wed", "Thu", "Fri"].map((dayName, idx) => {
                const targetDate = offsetDate(week.weekStart, idx);
                const dayData = week.days.find((d) => d.date === targetDate);
                return (
                  <div
                    key={dayName}
                    onClick={() => dayData && onSelectDay(dayData)}
                    className={`rounded-lg p-2 text-center ${
                      dayData ? `${pnlBg(dayData.pnl)} cursor-pointer hover:opacity-80` : "bg-stone-200/40 dark:bg-gray-800/20"
                    }`}
                  >
                    <div className="text-[10px] text-gray-500">{dayName}</div>
                    {dayData ? (
                      <>
                        <div className={`text-sm font-bold ${pnlColor(dayData.pnl)}`}>
                          {formatCurrency(dayData.pnl)}
                        </div>
                        <div className="text-[10px] text-gray-500">{dayData.transactions} txn</div>
                      </>
                    ) : (
                      <div className="text-xs text-gray-400 dark:text-gray-600 mt-1">—</div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function MonthlyView({ monthlyData }: { monthlyData: MonthlyPnL[] }) {
  const reversed = [...monthlyData].reverse();
  const best = monthlyData.reduce((a, b) => (b.pnl > a.pnl ? b : a), monthlyData[0]);
  const worst = monthlyData.reduce((a, b) => (b.pnl < a.pnl ? b : a), monthlyData[0]);

  return (
    <div className="space-y-4">
      {reversed.map((m) => {
        const avgPerDay = m.days.length > 0 ? m.pnl / m.days.length : 0;
        const winDays = m.days.filter((d) => d.pnl > 0).length;
        const lossDays = m.days.filter((d) => d.pnl < 0).length;
        const bestDay = m.days.reduce((a, b) => (b.pnl > a.pnl ? b : a), m.days[0]);
        const worstDay = m.days.reduce((a, b) => (b.pnl < a.pnl ? b : a), m.days[0]);

        return (
          <div key={m.month} className={`rounded-xl border p-5 ${pnlBg(m.pnl)}`}>
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-lg font-bold text-gray-900 dark:text-white">{m.label}</h3>
                <span className="text-xs text-gray-500 dark:text-gray-400">{m.days.length} trading days</span>
                {m === best && <span className="ml-2 text-xs bg-green-100 text-green-700 dark:bg-green-800/50 dark:text-green-300 px-2 py-0.5 rounded">Best</span>}
                {m === worst && <span className="ml-2 text-xs bg-red-100 text-red-700 dark:bg-red-800/50 dark:text-red-300 px-2 py-0.5 rounded">Worst</span>}
              </div>
              <div className="text-right">
                <div className={`text-2xl font-bold ${pnlColor(m.pnl)}`}>{formatCurrency(m.pnl)}</div>
                <div className="text-xs text-gray-400 dark:text-gray-500">{m.transactions} transactions</div>
              </div>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3 text-sm">
              <div className="bg-stone-100 dark:bg-gray-800/40 rounded-lg p-2">
                <div className="text-[10px] text-gray-500 uppercase">Avg/Day</div>
                <div className={`font-medium ${pnlColor(avgPerDay)}`}>{formatCurrency(avgPerDay)}</div>
              </div>
              <div className="bg-stone-100 dark:bg-gray-800/40 rounded-lg p-2">
                <div className="text-[10px] text-gray-500 uppercase">Win/Loss Days</div>
                <div className="font-medium">
                  <span className="text-green-400">{winDays}</span>
                  <span className="text-gray-500">/</span>
                  <span className="text-red-400">{lossDays}</span>
                </div>
              </div>
              <div className="bg-stone-100 dark:bg-gray-800/40 rounded-lg p-2">
                <div className="text-[10px] text-gray-500 uppercase">Win Rate</div>
                <div className="font-medium text-gray-700 dark:text-gray-200">
                  {m.days.length > 0 ? ((winDays / m.days.length) * 100).toFixed(0) : 0}%
                </div>
              </div>
              <div className="bg-stone-100 dark:bg-gray-800/40 rounded-lg p-2">
                <div className="text-[10px] text-gray-500 uppercase">Best Day</div>
                <div className="font-medium text-green-400">{bestDay ? formatCurrency(bestDay.pnl) : "—"}</div>
              </div>
              <div className="bg-stone-100 dark:bg-gray-800/40 rounded-lg p-2">
                <div className="text-[10px] text-gray-500 uppercase">Worst Day</div>
                <div className="font-medium text-red-400">{worstDay ? formatCurrency(worstDay.pnl) : "—"}</div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function DayDetail({
  day,
  trades,
  allRecords,
  manualPrices,
  onSetManualPrice,
  onClose,
}: {
  day: DailyPnL;
  trades: OrderRecord[];
  allRecords: OrderRecord[];
  manualPrices: ManualPrices;
  onSetManualPrice?: (dedupeKey: string, price: number) => void;
  onClose: () => void;
}) {
  // Group trades by contract (symbol + strike + expiry + type)
  const groupData = useMemo(() => {
    const map = new Map<string, { key: string; label: string; optionType: "CALL" | "PUT"; expiryDate: string; trades: OrderRecord[]; pnl: number; buyQty: number; sellQty: number; buyAmount: number; sellAmount: number; openQty: number; isFullyOpen: boolean; expiredWorthless: boolean; priorDayBuys: { qty: number; price: number; date: string }[] }>();

    for (const t of trades) {
      const key = `${t.symbol}|${t.strike}|${t.expiry}|${t.optionType}`;
      let group = map.get(key);
      if (!group) {
        group = {
          key,
          label: `${t.symbol} $${t.strike} ${t.expiry} ${t.optionType}`,
          optionType: t.optionType,
          expiryDate: t.expiryDate,
          trades: [],
          pnl: 0,
          buyQty: 0,
          sellQty: 0,
          buyAmount: 0,
          sellAmount: 0,
          openQty: 0,
          isFullyOpen: false,
          expiredWorthless: false,
          priorDayBuys: [],
        };
        map.set(key, group);
      }
      group.trades.push(t);
      if (t.side === "BUY") {
        group.buyQty += t.filledQty;
      } else {
        group.sellQty += t.filledQty;
      }
    }

    // Track cost basis per sell trade for P&L percentage
    const sellCostBasis = new Map<OrderRecord, number>(); // trade -> avg cost per contract

    // Calculate realized P&L using FIFO within each group
    // For sells with no same-day buy, look up original buy from all records
    for (const group of map.values()) {
      const buys: { qty: number; price: number }[] = [];
      const sortedTrades = [...group.trades].sort((a, b) => (a.filledTime?.getTime() || 0) - (b.filledTime?.getTime() || 0));

      for (const t of sortedTrades) {
        const amount = t.avgPrice * t.filledQty * 100;
        const commission = 0.65 * t.filledQty;
        if (t.side === "BUY") {
          buys.push({ qty: t.filledQty, price: t.avgPrice });
          group.buyAmount += amount + commission;
        } else {
          group.sellAmount += amount - commission;
          let rem = t.filledQty;
          let totalCostForThisSell = 0;
          let matchedForThisSell = 0;
          while (rem > 0 && buys.length > 0) {
            const oldest = buys[0];
            const matched = Math.min(rem, oldest.qty);
            group.pnl += (t.avgPrice - oldest.price) * matched * 100 - (0.65 * matched * 2);
            totalCostForThisSell += oldest.price * matched;
            matchedForThisSell += matched;
            oldest.qty -= matched;
            rem -= matched;
            if (oldest.qty === 0) buys.shift();
          }
          // Unmatched sells — find original buy from prior days
          if (rem > 0) {
            const contractKey = group.key;
            const [sym, strike, expiry, optType] = contractKey.split("|");
            // Find all prior-day buys for this contract using FIFO from all records
            const priorBuys = allRecords
              .filter((r) => r.side === "BUY" && r.symbol === sym && String(r.strike) === strike && r.expiry === expiry && r.optionType === optType && r.tradingDate < day.date)
              .sort((a, b) => (a.filledTime?.getTime() || 0) - (b.filledTime?.getTime() || 0));

            // Use weighted average of prior buys as cost basis
            let totalCost = 0;
            let matched = 0;
            for (const pb of priorBuys) {
              if (matched >= rem) break;
              const take = Math.min(pb.filledQty, rem - matched);
              totalCost += pb.avgPrice * take;
              matched += take;
            }
            if (matched > 0) {
              const avgBuyPrice = totalCost / matched;
              group.pnl += (t.avgPrice - avgBuyPrice) * matched * 100 - (0.65 * matched * 2);
              group.priorDayBuys.push({ qty: matched, price: avgBuyPrice, date: priorBuys[0]?.tradingDate || "" });
              totalCostForThisSell += avgBuyPrice * matched;
              matchedForThisSell += matched;
            }
            const unmatchedRem = rem - matched;
            if (unmatchedRem > 0) {
              group.pnl += t.avgPrice * unmatchedRem * 100 - (0.65 * unmatchedRem);
            }
          }

          // Store cost basis for this sell trade
          if (matchedForThisSell > 0) {
            sellCostBasis.set(t, totalCostForThisSell / matchedForThisSell);
          }
        }
      }

      // Remaining unmatched buys = open position or expired worthless
      group.openQty = buys.reduce((s, b) => s + b.qty, 0);

      // Check if the option has expired — if so, unmatched buys expired worthless
      // But only if there are no sells for this contract on later days (they were closed later)
      const today = new Date().toISOString().split("T")[0];
      if (group.openQty > 0 && group.expiryDate && group.expiryDate <= today) {
        const [sym, strike, expiry, optType] = group.key.split("|");
        // Check if there are future sells in allRecords that would close this position
        const futureSells = allRecords.filter(
          (r) => r.side === "SELL" && r.symbol === sym && String(r.strike) === strike && r.expiry === expiry && r.optionType === optType && r.tradingDate > day.date
        );
        const futureSellQty = futureSells.reduce((s, r) => s + r.filledQty, 0);
        const trueOpenQty = Math.max(0, group.openQty - futureSellQty);

        if (trueOpenQty > 0) {
          // Expired worthless — count as full loss only for truly unmatched qty
          for (const lot of buys) {
            if (lot.qty > 0) {
              const expiredQty = Math.min(lot.qty, trueOpenQty);
              group.pnl -= (lot.price * expiredQty * 100) + (0.65 * expiredQty);
            }
          }
          group.expiredWorthless = true;
          group.openQty = trueOpenQty;
        } else {
          // Position was closed on a later day — not expired worthless
          group.expiredWorthless = false;
          group.isFullyOpen = false;
        }
        group.openQty = 0;
        group.isFullyOpen = false;
      } else {
        group.isFullyOpen = group.sellQty === 0 && group.buyQty > 0 && group.openQty > 0;
      }
    }

    // Sort groups by P&L (best first, open positions at the end)
    const sortedGroups = Array.from(map.values()).sort((a, b) => {
      if (a.isFullyOpen && !b.isFullyOpen) return 1;
      if (!a.isFullyOpen && b.isFullyOpen) return -1;
      return b.pnl - a.pnl;
    });
    return { groups: sortedGroups, sellCostBasis };
  }, [trades, allRecords, day]);

  const { groups, sellCostBasis } = groupData;

  const tradingDuration = useMemo(() => {
    const times = trades
      .map((t) => t.filledTime?.getTime() || t.placedTime.getTime())
      .sort((a, b) => a - b);
    if (times.length < 2) return null;
    const diffMs = times[times.length - 1] - times[0];
    const hours = Math.floor(diffMs / (1000 * 60 * 60));
    const minutes = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
    if (hours === 0 && minutes === 0) return "< 1 min";
    if (hours === 0) return `${minutes}m`;
    return `${hours}h ${minutes}m`;
  }, [trades]);

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div
        className="bg-stone-50 dark:bg-gray-900 border border-stone-200 dark:border-gray-700 rounded-2xl p-6 max-w-3xl w-full max-h-[85vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-3">
            <h3 className="text-lg font-bold text-gray-900 dark:text-white">{formatDateLabel(day.date)}</h3>
            {tradingDuration && (
              <span className="text-xs bg-stone-200 text-gray-600 dark:bg-gray-800 dark:text-gray-400 px-2 py-1 rounded">
                ⏱ {tradingDuration}
              </span>
            )}
          </div>
          <button onClick={onClose} className="text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white text-2xl leading-none">&times;</button>
        </div>

        <div className="grid grid-cols-3 gap-3 mb-5">
          <div className={`text-center p-3 rounded-lg ${pnlBg(day.pnl)}`}>
            <div className="text-xs text-gray-500 dark:text-gray-400">Net P&L</div>
            <div className={`text-xl font-bold ${pnlColor(day.pnl)}`}>{formatCurrency(day.pnl)}</div>
          </div>
          <div className="text-center p-3 rounded-lg bg-stone-200/60 dark:bg-gray-800/50">
            <div className="text-xs text-gray-500 dark:text-gray-400">Bought</div>
            <div className="text-lg font-bold text-red-400">{formatCurrency(day.buyAmount)}</div>
          </div>
          <div className="text-center p-3 rounded-lg bg-stone-200/60 dark:bg-gray-800/50">
            <div className="text-xs text-gray-500 dark:text-gray-400">Sold</div>
            <div className="text-lg font-bold text-green-400">{formatCurrency(day.sellAmount)}</div>
          </div>
        </div>

        <div className="space-y-3">
          {groups.map((group) => {
            const isClosed = group.buyQty > 0 && group.sellQty > 0 && group.openQty === 0;
            const isPartiallyOpen = group.openQty > 0 && group.sellQty > 0;
            return (
              <div key={group.key} className={`rounded-lg border ${group.isFullyOpen ? "bg-stone-200/50 border-stone-300 dark:bg-gray-800/30 dark:border-gray-700/50" : pnlBg(group.pnl)} overflow-hidden`}>
                {/* Group Header */}
                <div className="flex items-center justify-between px-4 py-2.5">
                  <div className="flex items-center gap-2">
                    <span className="text-base font-bold text-gray-900 dark:text-white">{group.label.split(" ").slice(0, 2).join(" ")}</span>
                    <span
                      className={`text-xs px-1.5 py-0.5 rounded ${
                        group.optionType === "CALL" ? "bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300" : "bg-orange-100 text-orange-700 dark:bg-orange-900/50 dark:text-orange-300"
                      }`}
                    >
                      {group.optionType}
                    </span>
                    <span className="text-xs text-gray-400 dark:text-gray-500">{group.label.split(" ").slice(2, 5).join(" ")}</span>
                    {isClosed && (
                      <span className="text-[10px] bg-gray-200 text-gray-600 dark:bg-gray-700/50 dark:text-gray-400 px-1.5 py-0.5 rounded">
                        {group.buyQty}B / {group.sellQty}S
                      </span>
                    )}
                    {group.isFullyOpen && (
                      <span className="text-[10px] bg-yellow-100 text-yellow-700 dark:bg-yellow-900/50 dark:text-yellow-300 px-1.5 py-0.5 rounded">
                        OPEN ({group.openQty} contracts)
                      </span>
                    )}
                    {isPartiallyOpen && (
                      <span className="text-[10px] bg-yellow-100 text-yellow-700 dark:bg-yellow-900/50 dark:text-yellow-300 px-1.5 py-0.5 rounded">
                        {group.openQty} contracts still open
                      </span>
                    )}
                    {group.expiredWorthless && (
                      <span className="text-[10px] bg-red-100 text-red-700 dark:bg-red-900/50 dark:text-red-300 px-1.5 py-0.5 rounded">
                        EXPIRED WORTHLESS
                      </span>
                    )}
                  </div>
                  {group.isFullyOpen ? (
                    <span className="text-sm text-gray-400 dark:text-gray-500 italic">No P&L (open)</span>
                  ) : (
                    <span className={`text-base font-bold ${pnlColor(group.pnl)}`}>{formatCurrency(group.pnl)}</span>
                  )}
                </div>

                {/* Prior-day buy info for cross-day closes */}
                {group.priorDayBuys.length > 0 && (
                  <div className="px-3 py-1.5 border-t border-stone-200 dark:border-gray-800/40 bg-stone-100 dark:bg-gray-800/20">
                    {group.priorDayBuys.map((pb, i) => (
                        <div key={i} className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
                        <span className="text-purple-400">OPENED BUY</span>
                        <span>{pb.qty} contracts @ ${pb.price.toFixed(2)}</span>
                        <span className="text-gray-600">on {formatDateLabel(pb.date)}</span>
                      </div>
                    ))}
                  </div>
                )}

                <table className="w-full text-sm" style={{ tableLayout: "fixed" }}>
                  <colgroup>
                    <col style={{ width: "12%" }} />
                    <col style={{ width: "28%" }} />
                    <col style={{ width: "15%" }} />
                    <col style={{ width: "30%" }} />
                    <col style={{ width: "15%" }} />
                  </colgroup>
                  <tbody>
                    {group.trades
                      .sort((a, b) => (a.filledTime?.getTime() || 0) - (b.filledTime?.getTime() || 0))
                      .map((t, i) => (
                        <tr key={i} className="border-t border-stone-200/60 dark:border-gray-800/40 hover:bg-stone-200/40 dark:hover:bg-gray-800/20">
                          <td className={`pl-3 py-1.5 ${t.side === "BUY" ? "text-red-400" : "text-green-400"}`}>
                            {t.side}
                          </td>
                          <td className="py-1.5 text-gray-700 dark:text-gray-300">{t.filledQty} contracts</td>
                          <td className="py-1.5 text-gray-700 dark:text-gray-300">
                            {needsManualPrice(t, manualPrices) ? (
                              <ManualPriceInput
                                dedupeKey={t.dedupeKey}
                                onSave={onSetManualPrice}
                              />
                            ) : (
                              <>
                                @ ${t.avgPrice.toFixed(2)}
                                {t.isMarketOrder && (
                                  <span className="ml-1 text-[10px] text-yellow-600 dark:text-yellow-400">manual</span>
                                )}
                              </>
                            )}
                          </td>
                          <td className={`py-1.5 text-right font-medium ${t.side === "BUY" ? "text-red-400" : "text-green-400"}`}>
                            {needsManualPrice(t, manualPrices) ? (
                              <span className="text-yellow-600 dark:text-yellow-400 text-xs">Enter price</span>
                            ) : (
                              <>
                            {t.side === "SELL" && sellCostBasis.has(t) && (() => {
                              const cost = sellCostBasis.get(t)!;
                              const pctChange = ((t.avgPrice - cost) / cost) * 100;
                              return (
                                <span className={`mr-2 text-sm ${pctChange >= 0 ? "text-green-500" : "text-red-500"}`}>
                                  {pctChange >= 0 ? "+" : ""}{pctChange.toFixed(0)}%
                                </span>
                              );
                            })()}
                            {t.side === "BUY" ? "-" : "+"}${(t.avgPrice * t.filledQty * 100).toFixed(2)}
                              </>
                            )}
                          </td>
                          <td className="py-1.5 pr-3 text-right text-gray-400 dark:text-gray-500 whitespace-nowrap">
                            {t.filledTime
                              ? (() => {
                                  const sgtTime = t.filledTime.toLocaleTimeString("en-SG", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Singapore" });
                                  const sgtDate = t.filledTime.toLocaleDateString("en-CA", { timeZone: "Asia/Singapore" });
                                  const isNextDay = sgtDate !== t.tradingDate;
                                  return isNextDay ? <>{sgtTime} <span className="text-yellow-500 text-[10px]">+1</span></> : sgtTime;
                                })()
                              : "—"}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function ManualPriceInput({
  dedupeKey,
  onSave,
}: {
  dedupeKey: string;
  onSave?: (dedupeKey: string, price: number) => void;
}) {
  const [value, setValue] = useState("");

  const handleSave = () => {
    const price = parseFloat(value);
    if (!onSave || isNaN(price) || price <= 0) return;
    onSave(dedupeKey, price);
    setValue("");
  };

  return (
    <div className="flex items-center gap-1">
      <span className="text-[10px] text-yellow-600 dark:text-yellow-400">@market</span>
      <input
        type="number"
        step="0.01"
        min="0"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") handleSave();
        }}
        placeholder="0.00"
        className="w-16 rounded border border-yellow-400 bg-white px-1.5 py-0.5 text-xs text-gray-900 dark:border-yellow-700 dark:bg-gray-900 dark:text-white"
      />
      <button
        type="button"
        onClick={handleSave}
        disabled={!value || parseFloat(value) <= 0}
        className="rounded bg-yellow-500 px-1.5 py-0.5 text-[10px] font-medium text-white hover:bg-yellow-600 disabled:opacity-40"
      >
        Save
      </button>
    </div>
  );
}

function formatDateLabel(dateStr: string): string {
  const d = new Date(dateStr + "T12:00:00");
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

function offsetDate(dateStr: string, days: number): string {
  const d = new Date(dateStr + "T12:00:00");
  d.setDate(d.getDate() + days);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
