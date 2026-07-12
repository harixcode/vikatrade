# VikaTrade — Options P&L Tracker

Options trading performance dashboard. Analyse your Webull order history offline via CSV, or connect live to the Webull OpenAPI for real-time positions.

## Quick Start

### Frontend only (P&L Calendar — no backend needed)

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:3000, go to the **P&L Calendar** tab, and drop in your Webull CSV.

### Full stack (Live Positions tab)

```bash
# Terminal 1 — backend
cd backend
python3.13 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000

# Terminal 2 — frontend
cd frontend
npm install
npm run dev
```

## P&L Calendar (CSV Mode)

No backend or API keys required.

1. Export your order records from the Webull app: **More → Orders → Export**
2. Drop the CSV onto the upload zone (or click **Choose CSV File**)
3. Only filled options trades (CALL / PUT) are analysed — everything else is ignored

### Views

| View | What it shows |
|------|---------------|
| **Calendar** | Monthly grid — click a day to see every trade in detail |
| **Weekly** | Week-by-week breakdown with Mon–Fri tiles |
| **Monthly** | All months ranked with stats per month |

### Summary cards

The five cards at the top (P&L, Transactions, Trading Days, Win Days, Loss Days) show **all-time totals** by default. Click any month tab in Calendar view to filter them to that month.

### Day detail modal

Clicking a calendar day opens a breakdown of every contract traded that day:

- Trades grouped by contract (symbol + strike + expiry + type)
- FIFO P&L calculation — cross-day positions are resolved against prior-day buys from the full history
- Badges for open positions, partially-closed, and expired-worthless contracts
- Percentage gain/loss shown next to each sell relative to its cost basis
- SGT timestamps with a `+1` indicator for fills that crossed midnight

### Appearance

A sun/moon toggle in the header switches between dark and light mode. The preference is saved to `localStorage`.

---

## Live Positions (requires backend)

### Environment switching

Edit `backend/.env`:

```env
# Switch between "uat" (paper) and "prod" (live)
ENVIRONMENT=uat

PROD_APP_KEY=your_key
PROD_APP_SECRET=your_secret
```

### Features

- Account overview — total value, cash balance, buying power
- Today's P&L
- Open positions with unrealized P&L
- Closed trade history with realized P&L
- Win rate and performance stats
- Daily balance snapshots for overall return tracking

---

## Architecture

```
Next.js (localhost:3000)
  ├── P&L Calendar tab  ── CSV parsed entirely in-browser (no backend)
  └── Live Positions tab ── FastAPI (localhost:8000) → Webull OpenAPI
                                        ↓
                                    SQLite (local snapshots)
```
