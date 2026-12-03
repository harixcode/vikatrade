"use client";

import { useState, useCallback, useEffect } from "react";
import { api } from "../lib/api";
import AccountOverview from "../components/AccountOverview";
import OpenPositions from "../components/OpenPositions";
import TradeHistory from "../components/TradeHistory";
import { parseOrderCSV, ManualPrices, OrderRecord } from "../lib/csvParser";
import { clearRecords, loadMeta, loadRecords, mergeRecords, saveRecords } from "../lib/csvStorage";
import { loadManualPrices, saveManualPrice } from "../lib/manualPrices";
import PnLCalendar from "../components/PnLCalendar";

type Tab = "live" | "pnl";

export default function Dashboard() {
  const [activeTab, setActiveTab] = useState<Tab>("pnl");
  const [isDark, setIsDark] = useState(true);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setIsDark(document.documentElement.classList.contains("dark"));
  }, []);

  const toggleTheme = () => {
    const newDark = !isDark;
    setIsDark(newDark);
    document.documentElement.classList.toggle("dark", newDark);
    try { localStorage.setItem("theme", newDark ? "dark" : "light"); } catch (e) {}
  };
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [accountId, setAccountId] = useState<string | null>(null);
  const [balance, setBalance] = useState<any>(null);
  const [positions, setPositions] = useState<any>(null);
  const [closedTrades, setClosedTrades] = useState<any[]>([]);
  const [tradeSummary, setTradeSummary] = useState<any>(null);
  const [performance, setPerformance] = useState<any>(null);
  const [environment, setEnvironment] = useState<string>("uat");

  // CSV P&L state
  const [csvRecords, setCsvRecords] = useState<OrderRecord[] | null>(null);
  const [csvFileName, setCsvFileName] = useState<string>("");
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [manualPrices, setManualPrices] = useState<ManualPrices>({});
  const [dragOver, setDragOver] = useState(false);

  useEffect(() => {
    const stored = loadRecords();
    setManualPrices(loadManualPrices());
    if (stored.length > 0) {
      setCsvRecords(stored);
      setCsvFileName(loadMeta()?.lastFileName ?? "Saved trades");
    }
  }, []);

  const handleFile = useCallback((file: File) => {
    setCsvFileName(file.name);
    const reader = new FileReader();
    reader.onload = (e) => {
      const text = e.target?.result as string;
      const parsed = parseOrderCSV(text);
      const { merged, added } = mergeRecords(loadRecords(), parsed);
      saveRecords(merged, file.name);
      setCsvRecords(merged);
      setUploadNotice(
        added > 0
          ? `${added} new trade${added === 1 ? "" : "s"} added (${merged.length} total)`
          : `No new trades — ${merged.length} total in history`
      );
    };
    reader.readAsText(file);
  }, []);

  const handleClearHistory = useCallback(() => {
    clearRecords();
    setCsvRecords(null);
    setCsvFileName("");
    setUploadNotice(null);
    setManualPrices({});
  }, []);

  const handleSetManualPrice = useCallback((dedupeKey: string, price: number) => {
    setManualPrices(saveManualPrice(dedupeKey, price));
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragOver(false);
      const file = e.dataTransfer.files[0];
      if (file && file.name.endsWith(".csv")) {
        handleFile(file);
      }
    },
    [handleFile]
  );

  const handleInputChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file) handleFile(file);
    },
    [handleFile]
  );

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      // Get health/environment info
      const health = await api.health();
      setEnvironment(health.environment);

      // Get accounts
      const accounts = await api.getAccounts();
      const accId = accounts?.[0]?.account_id;
      if (!accId) {
        setError("No accounts found");
        setLoading(false);
        return;
      }
      setAccountId(accId);

      // Fetch all data in parallel
      const [balanceRes, positionsRes, performanceRes, closedRes, summaryRes] = await Promise.all([
        api.getBalance(accId),
        api.getPositions(accId),
        api.getPerformance(),
        api.getClosedTrades(),
        api.getTradeSummary(),
      ]);

      setBalance(balanceRes);
      setPositions(positionsRes);
      setPerformance(performanceRes);
      setClosedTrades(closedRes);
      setTradeSummary(summaryRes);

      // Take daily snapshot
      await api.takeSnapshot(accId);
    } catch (err: any) {
      setError(err.message || "Failed to fetch data");
    } finally {
      setLoading(false);
    }
  }, []);

  const syncTrades = useCallback(async () => {
    if (!accountId) return;
    setSyncing(true);
    try {
      await api.syncTrades(accountId);
      const [closedRes, summaryRes] = await Promise.all([
        api.getClosedTrades(),
        api.getTradeSummary(),
      ]);
      setClosedTrades(closedRes);
      setTradeSummary(summaryRes);
    } catch (err: any) {
      setError(err.message || "Failed to sync trades");
    } finally {
      setSyncing(false);
    }
  }, [accountId]);

  return (
    <div className="min-h-screen bg-stone-100 dark:bg-black text-gray-900 dark:text-white">
      {/* Header */}
      <header className="border-b border-gray-200 dark:border-gray-800 px-6 py-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-light tracking-[0.15em] uppercase" style={{ fontFamily: 'var(--font-inter)' }}>
              vika<span className="font-medium text-green-500">trade</span>
            </h1>
            <p className="text-[10px] text-gray-600 tracking-[0.3em] uppercase" style={{ fontFamily: 'var(--font-inter)' }}>Options P&L Tracker</p>
          </div>
          <div className="flex items-center gap-3">
            {/* Dark mode toggle */}
            <button
              onClick={toggleTheme}
              className="p-2 rounded-lg bg-gray-200 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-300 dark:hover:bg-gray-700 transition-colors"
              title={isDark ? "Switch to light mode" : "Switch to dark mode"}
            >
              {isDark ? (
                <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z" />
                </svg>
              ) : (
                <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" />
                </svg>
              )}
            </button>
            {/* Tabs */}
            <div className="flex bg-gray-200 dark:bg-gray-800 rounded-lg p-0.5 mr-4">
              <button
                onClick={() => setActiveTab("pnl")}
                className={`px-4 py-1.5 text-sm rounded-md transition-colors ${
                  activeTab === "pnl" ? "bg-green-600 text-white" : "text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white"
                }`}
              >
                P&L Calendar
              </button>
              <button
                onClick={() => setActiveTab("live")}
                className={`px-4 py-1.5 text-sm rounded-md transition-colors ${
                  activeTab === "live" ? "bg-green-600 text-white" : "text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white"
                }`}
              >
                Live Positions
              </button>
            </div>
            {activeTab === "live" && (
              <>
                <button
                  onClick={syncTrades}
                  disabled={syncing || !accountId}
                  className="px-4 py-2 text-sm bg-gray-200 hover:bg-gray-300 dark:bg-gray-800 dark:hover:bg-gray-700 text-gray-700 dark:text-white rounded-lg disabled:opacity-50 transition-colors flex items-center gap-2"
                >
                  {syncing && (
                    <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                    </svg>
                  )}
                  {syncing ? "Syncing..." : "Sync Trades"}
                </button>
                <button
                  onClick={refresh}
                  disabled={loading}
                  className="px-4 py-2 text-sm bg-green-600 hover:bg-green-700 rounded-lg disabled:opacity-50 transition-colors flex items-center gap-2"
                >
                  {loading && (
                    <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                    </svg>
                  )}
                  {loading ? "Fetching..." : "Refresh"}
                </button>
              </>
            )}
            {activeTab === "pnl" && csvRecords && (
              <div className="flex items-center gap-3">
                <span className="text-xs text-gray-500">{csvFileName}</span>
                <span className="text-xs bg-gray-200 text-gray-600 dark:bg-gray-800 dark:text-gray-300 px-2 py-1 rounded">
                  {csvRecords.length} trades saved
                </span>
                <label className="cursor-pointer text-xs text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white underline">
                  Upload CSV
                  <input type="file" accept=".csv" onChange={handleInputChange} className="hidden" />
                </label>
                <button
                  onClick={handleClearHistory}
                  className="text-xs text-gray-500 hover:text-red-600 dark:text-gray-400 dark:hover:text-red-400 underline"
                >
                  Clear history
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-6 py-8 space-y-6">
        {error && activeTab === "live" && (
          <div className="bg-red-50 border border-red-300 text-red-600 dark:bg-red-900/30 dark:border-red-800 dark:text-red-300 px-4 py-3 rounded-lg">
            {error}
          </div>
        )}

        {/* P&L Calendar Tab */}
        {activeTab === "pnl" && (
          <>
            {!csvRecords ? (
              <div
                onDrop={handleDrop}
                onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                onDragLeave={() => setDragOver(false)}
                className={`border-2 border-dashed rounded-2xl p-16 text-center transition-colors ${
                  dragOver ? "border-blue-500 bg-blue-50" : "border-stone-300 hover:border-stone-400 dark:border-gray-700 dark:hover:border-gray-500"
                }`}
              >
                <div className="text-4xl mb-4">📊</div>
                <h2 className="text-xl font-bold mb-2">Upload Webull Order Records</h2>
                <p className="text-gray-500 dark:text-gray-400 mb-6 max-w-md mx-auto">
                  Export your order records CSV from the Webull app and drop it here.
                  Only options trades (CALL/PUT) will be analyzed.
                </p>
                <label className="inline-block cursor-pointer">
                  <span className="bg-green-600 hover:bg-green-500 text-white px-6 py-3 rounded-lg font-medium transition-colors">
                    Choose CSV File
                  </span>
                  <input type="file" accept=".csv" onChange={handleInputChange} className="hidden" />
                </label>
                <p className="text-xs text-gray-600 mt-4">or drag and drop</p>
                <p className="text-xs text-gray-500 mt-6 max-w-md mx-auto">
                  Trades are saved locally in your browser. Upload again anytime — only new trades are added.
                </p>
              </div>
            ) : csvRecords.length === 0 ? (
              <div className="text-center py-16">
                <div className="text-4xl mb-4">🤔</div>
                <h2 className="text-xl font-bold mb-2">No Option Trades Found</h2>
                  <p className="text-gray-500 dark:text-gray-400 mb-4">
                  The file didn&apos;t contain any filled options trades (CALL/PUT).
                </p>
                <label className="cursor-pointer text-blue-600 hover:text-blue-500 dark:text-blue-400 dark:hover:text-blue-300 underline">
                  Try another file
                  <input type="file" accept=".csv" onChange={handleInputChange} className="hidden" />
                </label>
              </div>
            ) : (
              <>
                {uploadNotice && (
                  <div className="mb-4 rounded-lg border border-green-300 bg-green-50 px-4 py-2 text-sm text-green-800 dark:border-green-800 dark:bg-green-900/20 dark:text-green-300">
                    {uploadNotice}
                  </div>
                )}
                <PnLCalendar
                  records={csvRecords}
                  manualPrices={manualPrices}
                  onSetManualPrice={handleSetManualPrice}
                />
              </>
            )}
          </>
        )}

        {/* Live Positions Tab */}
        {activeTab === "live" && (
          <>
            {!balance && !loading && (
              <div className="text-center py-20">
                <h2 className="text-3xl font-bold mb-2">Your Options Command Center</h2>
                <p className="text-gray-500 dark:text-gray-400 text-lg mb-6">Track open contracts, monitor P&L, and review your premium income</p>
                <button
                  onClick={refresh}
                  className="px-6 py-3 bg-green-600 hover:bg-green-700 rounded-lg transition-colors text-lg font-medium"
                >
                  Load Positions
                </button>
                <div className="mt-8 grid grid-cols-3 gap-6 max-w-md mx-auto text-sm text-gray-500">
                  <div>
                    <p className="text-gray-700 dark:text-gray-300 font-medium">Positions</p>
                    <p>Open contracts</p>
                  </div>
                  <div>
                    <p className="text-gray-700 dark:text-gray-300 font-medium">P&L</p>
                    <p>Realized gains</p>
                  </div>
                  <div>
                    <p className="text-gray-700 dark:text-gray-300 font-medium">History</p>
                    <p>Closed trades</p>
                  </div>
                </div>
              </div>
            )}

            {balance && (
              <>
                <AccountOverview
                  balance={balance}
                  performance={performance}
                  environment={environment}
                />
                <OpenPositions positions={positions} />
                <TradeHistory trades={closedTrades} summary={tradeSummary} />
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
}
