"use client";

import { useState, useCallback, useEffect } from "react";
import { parseOrderCSV, ManualPrices, OrderRecord } from "../../lib/csvParser";
import { clearRecords, loadMeta, loadRecords, mergeRecords, saveRecords } from "../../lib/csvStorage";
import { loadManualPrices, saveManualPrice } from "../../lib/manualPrices";
import PnLCalendar from "../../components/PnLCalendar";

export default function PnLDashboard() {
  const [records, setRecords] = useState<OrderRecord[] | null>(null);
  const [fileName, setFileName] = useState<string>("");
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [manualPrices, setManualPrices] = useState<ManualPrices>({});
  const [dragOver, setDragOver] = useState(false);

  useEffect(() => {
    const stored = loadRecords();
    setManualPrices(loadManualPrices());
    if (stored.length > 0) {
      setRecords(stored);
      setFileName(loadMeta()?.lastFileName ?? "Saved trades");
    }
  }, []);

  const handleFile = useCallback((file: File) => {
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = (e) => {
      const text = e.target?.result as string;
      const parsed = parseOrderCSV(text);
      const { merged, added } = mergeRecords(loadRecords(), parsed);
      saveRecords(merged, file.name);
      setRecords(merged);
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
    setRecords(null);
    setFileName("");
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

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white">
      {/* Header */}
      <header className="border-b border-gray-800 px-6 py-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold tracking-tight">VikaTrade</h1>
            <p className="text-xs text-gray-500">Options P&L Calendar</p>
          </div>
          {records && (
            <div className="flex items-center gap-3">
              <span className="text-xs text-gray-500">{fileName}</span>
              <span className="text-xs bg-gray-800 text-gray-300 px-2 py-1 rounded">
                {records.length} trades saved
              </span>
              <label className="cursor-pointer text-xs text-gray-400 hover:text-white underline">
                Upload CSV
                <input type="file" accept=".csv" onChange={handleInputChange} className="hidden" />
              </label>
              <button
                onClick={handleClearHistory}
                className="text-xs text-gray-400 hover:text-red-400 underline"
              >
                Clear history
              </button>
            </div>
          )}
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-6 py-6">
        {!records ? (
          /* Upload Area */
          <div
            onDrop={handleDrop}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            className={`border-2 border-dashed rounded-2xl p-16 text-center transition-colors ${
              dragOver
                ? "border-blue-500 bg-blue-900/10"
                : "border-gray-700 hover:border-gray-500"
            }`}
          >
            <div className="text-4xl mb-4">📊</div>
            <h2 className="text-xl font-bold mb-2">Upload Webull Order Records</h2>
            <p className="text-gray-400 mb-6 max-w-md mx-auto">
              Export your order records CSV from the Webull app and drop it here.
              Only options trades (CALL/PUT) will be analyzed.
            </p>
            <label className="inline-block cursor-pointer">
              <span className="bg-blue-600 hover:bg-blue-500 text-white px-6 py-3 rounded-lg font-medium transition-colors">
                Choose CSV File
              </span>
              <input
                type="file"
                accept=".csv"
                onChange={handleInputChange}
                className="hidden"
              />
            </label>
            <p className="text-xs text-gray-600 mt-4">or drag and drop</p>
            <p className="text-xs text-gray-500 mt-6 max-w-md mx-auto">
              Trades are saved locally in your browser. Upload again anytime — only new trades are added.
            </p>
          </div>
        ) : records.length === 0 ? (
          <div className="text-center py-16">
            <div className="text-4xl mb-4">🤔</div>
            <h2 className="text-xl font-bold mb-2">No Option Trades Found</h2>
            <p className="text-gray-400 mb-4">
              The file didn&apos;t contain any filled options trades (CALL/PUT).
            </p>
            <label className="cursor-pointer text-blue-400 hover:text-blue-300 underline">
              Try another file
              <input type="file" accept=".csv" onChange={handleInputChange} className="hidden" />
            </label>
          </div>
        ) : (
          <>
            {uploadNotice && (
              <div className="mb-4 rounded-lg border border-green-800 bg-green-900/20 px-4 py-2 text-sm text-green-300">
                {uploadNotice}
              </div>
            )}
            <PnLCalendar
              records={records}
              manualPrices={manualPrices}
              onSetManualPrice={handleSetManualPrice}
            />
          </>
        )}
      </main>
    </div>
  );
}
