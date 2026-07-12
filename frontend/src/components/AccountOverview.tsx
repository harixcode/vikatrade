"use client";

interface AccountOverviewProps {
  balance: any;
  performance: any;
  environment: string;
}

export default function AccountOverview({ balance, performance, environment }: AccountOverviewProps) {
  const totalValue = parseFloat(balance?.net_liquidation || balance?.total_market_value || 0);
  const cashBalance = parseFloat(balance?.cash_balance || 0);
  const buyingPower = parseFloat(balance?.buying_power || 0);
  const dailyPnl = parseFloat(balance?.day_profit_loss || balance?.daily_pnl || 0);

  const overallReturn = performance?.overall_return || 0;
  const overallReturnPct = performance?.overall_return_pct || 0;

  return (
    <div className="bg-gray-900 rounded-xl p-6 border border-gray-800">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-xl font-semibold text-white">Account Overview</h2>
        <span className={`text-xs px-2 py-1 rounded-full ${
          environment === "prod" ? "bg-red-900 text-red-300" : "bg-yellow-900 text-yellow-300"
        }`}>
          {environment.toUpperCase()}
        </span>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div>
          <p className="text-gray-400 text-sm">Total Value</p>
          <p className="text-2xl font-bold text-white">${totalValue.toLocaleString(undefined, { minimumFractionDigits: 2 })}</p>
        </div>

        <div>
          <p className="text-gray-400 text-sm">Today&apos;s P&L</p>
          <p className={`text-2xl font-bold ${dailyPnl >= 0 ? "text-green-400" : "text-red-400"}`}>
            {dailyPnl >= 0 ? "+" : ""}${dailyPnl.toLocaleString(undefined, { minimumFractionDigits: 2 })}
          </p>
        </div>

        <div>
          <p className="text-gray-400 text-sm">Cash Balance</p>
          <p className="text-2xl font-bold text-white">${cashBalance.toLocaleString(undefined, { minimumFractionDigits: 2 })}</p>
        </div>

        <div>
          <p className="text-gray-400 text-sm">Overall Return</p>
          <p className={`text-2xl font-bold ${overallReturn >= 0 ? "text-green-400" : "text-red-400"}`}>
            {overallReturn >= 0 ? "+" : ""}${overallReturn.toLocaleString(undefined, { minimumFractionDigits: 2 })}
            <span className="text-sm ml-1">({overallReturnPct}%)</span>
          </p>
        </div>
      </div>

      <div className="mt-3 text-gray-500 text-xs">
        Buying Power: ${buyingPower.toLocaleString(undefined, { minimumFractionDigits: 2 })}
      </div>
    </div>
  );
}
