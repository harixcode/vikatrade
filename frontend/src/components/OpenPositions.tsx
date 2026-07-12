"use client";

interface Position {
  symbol: string;
  instrument_type?: string;
  quantity: number;
  cost_price?: number;
  market_value?: number;
  unrealized_pnl?: number;
  unrealized_pnl_pct?: number;
  last_price?: number;
  [key: string]: any;
}

interface OpenPositionsProps {
  positions: any;
}

export default function OpenPositions({ positions }: OpenPositionsProps) {
  // Positions may come as array or nested under a key
  const allPositions: Position[] = Array.isArray(positions)
    ? positions
    : positions?.positions || positions?.list || [];

  // Filter to options only
  const positionList = allPositions.filter(
    (pos) => {
      const type = (pos.instrument_type || pos.asset_type || "").toUpperCase();
      return type === "OPTION" || type === "OPTIONS" || type.includes("OPTION");
    }
  );

  if (positionList.length === 0) {
    return (
      <div className="bg-gray-900 rounded-xl p-6 border border-gray-800">
        <h2 className="text-xl font-semibold text-white mb-4">Options Positions</h2>
        <p className="text-gray-500">No open options positions</p>
      </div>
    );
  }

  return (
    <div className="bg-gray-900 rounded-xl p-6 border border-gray-800">
      <h2 className="text-xl font-semibold text-white mb-4">
        Options Positions <span className="text-gray-500 text-sm">({positionList.length})</span>
      </h2>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-gray-400 border-b border-gray-800">
              <th className="text-left py-2">Contract</th>
              <th className="text-right py-2">Qty</th>
              <th className="text-right py-2">Avg Cost</th>
              <th className="text-right py-2">Last Price</th>
              <th className="text-right py-2">P&L</th>
            </tr>
          </thead>
          <tbody>
            {positionList.map((pos, i) => {
              const pnl = parseFloat(String(pos.unrealized_pnl || pos.unrealized_profit_loss || 0));
              const costPrice = parseFloat(String(pos.cost_price || pos.avg_cost || 0));
              const lastPrice = parseFloat(String(pos.last_price || pos.market_price || 0));
              const qty = parseFloat(String(pos.quantity || pos.qty || 0));

              // Build contract name from legs
              const leg = pos.legs?.[0];
              const optionType = leg?.option_type || "";
              const strike = leg?.option_exercise_price ? parseFloat(leg.option_exercise_price) : null;
              const expiry = leg?.option_expire_date || "";
              const contractName = optionType
                ? `${pos.symbol} ${optionType} $${strike} ${expiry}`
                : pos.symbol;

              return (
                <tr key={i} className="border-b border-gray-800/50 hover:bg-gray-800/30">
                  <td className="py-3">
                    <div className="font-medium text-white">{pos.symbol}</div>
                    <div className="text-xs text-gray-400">
                      <span className={optionType === "CALL" ? "text-green-400" : "text-red-400"}>
                        {optionType}
                      </span>
                      {strike && <span> ${strike}</span>}
                      {expiry && <span> • {expiry}</span>}
                    </div>
                  </td>
                  <td className="py-3 text-right text-white">{qty}</td>
                  <td className="py-3 text-right text-white">
                    ${costPrice.toFixed(2)}
                  </td>
                  <td className="py-3 text-right text-white">
                    ${lastPrice.toFixed(2)}
                  </td>
                  <td className={`py-3 text-right font-medium ${pnl >= 0 ? "text-green-400" : "text-red-400"}`}>
                    {pnl >= 0 ? "+" : ""}${pnl.toFixed(2)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
