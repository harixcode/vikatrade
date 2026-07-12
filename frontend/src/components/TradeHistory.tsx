"use client";

import { useState } from "react";

interface ClosedTrade {
  id: number;
  symbol: string;
  instrument_type: string | null;
  quantity: number;
  entry_price: number;
  exit_price: number;
  realized_pnl: number;
  realized_pnl_pct: number;
  opened_at: string | null;
  closed_at: string | null;
  option_type: string | null;
  strike_price: number | null;
  option_expire_date: string | null;
  position_intent_open: string | null;
  position_intent_close: string | null;
}

interface TradeHistoryProps {
  trades: ClosedTrade[];
  summary: {
    total_trades: number;
    winning_trades: number;
    losing_trades: number;
    total_realized_pnl: number;
    win_rate: number;
  } | null;
}

type TabKey = string; // "today" | "yesterday" | "day-N" | "all"

// Get start of a US Eastern Time day, N days ago, as a UTC Date
function getETDayStart(daysAgo: number): Date {
  // Get current time in ET
  const nowET = new Date(new Date().toLocaleString("en-US", { timeZone: "America/New_York" }));
  nowET.setDate(nowET.getDate() - daysAgo);
  nowET.setHours(0, 0, 0, 0);

  // Convert back to UTC: format as ISO string in ET, then parse
  // We need the UTC equivalent of midnight ET
  const etDateStr = nowET.toLocaleDateString("en-CA"); // yyyy-MM-dd
  return new Date(`${etDateStr}T00:00:00-04:00`); // EDT (UTC-4)
}

function getETDayEnd(daysAgo: number): Date {
  const etDateStr = (() => {
    const nowET = new Date(new Date().toLocaleString("en-US", { timeZone: "America/New_York" }));
    nowET.setDate(nowET.getDate() - daysAgo);
    return nowET.toLocaleDateString("en-CA");
  })();
  return new Date(`${etDateStr}T23:59:59-04:00`); // EDT (UTC-4)
}

function formatDateLabel(daysAgo: number): string {
  const d = new Date(new Date().toLocaleString("en-US", { timeZone: "America/New_York" }));
  d.setDate(d.getDate() - daysAgo);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function filterByTab(trades: ClosedTrade[], tab: TabKey): ClosedTrade[] {
  if (tab === "all") return trades;

  let daysAgo: number;
  if (tab === "today") {
    daysAgo = 0;
  } else if (tab === "yesterday") {
    daysAgo = 1;
  } else {
    // "day-2", "day-3", "day-4"
    daysAgo = parseInt(tab.split("-")[1], 10);
  }

  const startDate = getETDayStart(daysAgo);
  const endDate = getETDayEnd(daysAgo);

  return trades.filter((t) => {
    if (!t.closed_at) return false;
    const closedDate = new Date(t.closed_at);
    return closedDate >= startDate && closedDate <= endDate;
  });
}

export default function TradeHistory({ trades, summary }: TradeHistoryProps) {
  const [activeTab, setActiveTab] = useState<TabKey>("today");

  const tabs: { key: TabKey; label: string }[] = [
    { key: "today", label: "Today" },
    { key: "yesterday", label: "Yesterday" },
    { key: "day-2", label: formatDateLabel(2) },
    { key: "day-3", label: formatDateLabel(3) },
    { key: "day-4", label: formatDateLabel(4) },
    { key: "all", label: "All" },
  ];

  const filteredTrades = filterByTab(trades, activeTab);
  const tabPnl = filteredTrades.reduce((sum, t) => sum + t.realized_pnl, 0);

  return (
    <div className="bg-gray-900 rounded-xl p-6 border border-gray-800">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-xl font-semibold text-white">Closed Trades</h2>
        {filteredTrades.length > 0 && (
          <span className={`text-sm font-medium ${tabPnl >= 0 ? "text-green-400" : "text-red-400"}`}>
            {tabPnl >= 0 ? "+" : ""}${tabPnl.toFixed(2)}
          </span>
        )}
      </div>

      {/* Tabs */}
      <div className="flex gap-1 mb-4 bg-gray-800/50 rounded-lg p-1">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`px-4 py-2 text-sm rounded-md transition-colors ${
              activeTab === tab.key
                ? "bg-blue-600 text-white"
                : "text-gray-400 hover:text-white"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {summary && summary.total_trades > 0 && activeTab === "all" && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-6 p-4 bg-gray-800/50 rounded-lg">
          <div>
            <p className="text-gray-400 text-xs">Total Trades</p>
            <p className="text-lg font-bold text-white">{summary.total_trades}</p>
          </div>
          <div>
            <p className="text-gray-400 text-xs">Win Rate</p>
            <p className="text-lg font-bold text-white">{summary.win_rate}%</p>
          </div>
          <div>
            <p className="text-gray-400 text-xs">Winners</p>
            <p className="text-lg font-bold text-green-400">{summary.winning_trades}</p>
          </div>
          <div>
            <p className="text-gray-400 text-xs">Losers</p>
            <p className="text-lg font-bold text-red-400">{summary.losing_trades}</p>
          </div>
          <div>
            <p className="text-gray-400 text-xs">Total Realized P&L</p>
            <p className={`text-lg font-bold ${summary.total_realized_pnl >= 0 ? "text-green-400" : "text-red-400"}`}>
              {summary.total_realized_pnl >= 0 ? "+" : ""}${summary.total_realized_pnl.toFixed(2)}
            </p>
          </div>
        </div>
      )}

      {filteredTrades.length === 0 ? (
        <p className="text-gray-500">No closed trades for this period. Sync your trade history to see them here.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-gray-400 border-b border-gray-800">
                <th className="text-left py-2">Symbol</th>
                <th className="text-left py-2">Side</th>
                <th className="text-right py-2">Qty</th>
                <th className="text-right py-2">Entry</th>
                <th className="text-right py-2">Exit</th>
                <th className="text-right py-2">P&L</th>
                <th className="text-right py-2">P&L %</th>
                <th className="text-right py-2">Closed</th>
              </tr>
            </thead>
            <tbody>
              {filteredTrades.map((trade) => (
                <tr key={trade.id} className="border-b border-gray-800/50 hover:bg-gray-800/30">
                  <td className="py-3 font-medium text-white">{trade.symbol}</td>
                  <td className="py-3 text-gray-400 text-xs">
                    {trade.position_intent_open?.replace(/_/g, " ") || "BUY → SELL"}
                  </td>
                  <td className="py-3 text-right text-white">{trade.quantity}</td>
                  <td className="py-3 text-right text-white">${trade.entry_price.toFixed(2)}</td>
                  <td className="py-3 text-right text-white">${trade.exit_price.toFixed(2)}</td>
                  <td className={`py-3 text-right font-medium ${trade.realized_pnl >= 0 ? "text-green-400" : "text-red-400"}`}>
                    {trade.realized_pnl >= 0 ? "+" : ""}${trade.realized_pnl.toFixed(2)}
                  </td>
                  <td className={`py-3 text-right ${trade.realized_pnl_pct >= 0 ? "text-green-400" : "text-red-400"}`}>
                    {trade.realized_pnl_pct >= 0 ? "+" : ""}{trade.realized_pnl_pct.toFixed(2)}%
                  </td>
                  <td className="py-3 text-right text-gray-400">
                    {trade.closed_at ? new Date(trade.closed_at).toLocaleString('en-SG', { timeZone: 'Asia/Singapore', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true }) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
