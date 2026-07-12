from fastapi import APIRouter, HTTPException
from datetime import date
from sqlalchemy.orm import Session
from app.webull_client import get_trade_client
from app.models import get_db, DailySnapshot

router = APIRouter(prefix="/api/account", tags=["account"])


@router.get("/list")
def get_accounts():
    """Get all accounts under the credentials."""
    try:
        trade_client = get_trade_client()
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))
    res = trade_client.account_v2.get_account_list()
    if res.status_code == 200:
        return res.json()
    raise HTTPException(status_code=res.status_code, detail=res.text)


@router.get("/balance/{account_id}")
def get_balance(account_id: str):
    """Get account balance, buying power, and cash details."""
    try:
        trade_client = get_trade_client()
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))
    res = trade_client.account_v2.get_account_balance(account_id)
    if res.status_code == 200:
        return res.json()
    raise HTTPException(status_code=res.status_code, detail=res.text)


@router.get("/positions/{account_id}")
def get_positions(account_id: str):
    """Get current holdings and positions (includes options)."""
    try:
        trade_client = get_trade_client()
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))
    res = trade_client.account_v2.get_account_position(account_id)
    if res.status_code == 200:
        return res.json()
    raise HTTPException(status_code=res.status_code, detail=res.text)


@router.post("/snapshot/{account_id}")
def take_daily_snapshot(account_id: str):
    """Save today's account value to track performance over time."""
    try:
        trade_client = get_trade_client()
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))
    res = trade_client.account_v2.get_account_balance(account_id)
    if res.status_code != 200:
        raise HTTPException(status_code=res.status_code, detail=res.text)

    balance_data = res.json()

    # Extract values - field names may vary, we'll handle gracefully
    total_value = float(balance_data.get("net_liquidation", 0) or
                        balance_data.get("total_market_value", 0) or 0)
    cash = float(balance_data.get("cash_balance", 0) or 0)
    buying_power_val = float(balance_data.get("buying_power", 0) or 0)

    db = next(get_db())
    try:
        today = date.today()
        existing = db.query(DailySnapshot).filter(DailySnapshot.date == today).first()
        if existing:
            existing.total_value = total_value
            existing.cash_balance = cash
            existing.buying_power = buying_power_val
        else:
            snapshot = DailySnapshot(
                date=today,
                total_value=total_value,
                cash_balance=cash,
                buying_power=buying_power_val,
            )
            db.add(snapshot)
        db.commit()
        return {"message": "Snapshot saved", "date": str(today), "total_value": total_value}
    finally:
        db.close()


@router.get("/performance")
def get_performance():
    """Get historical performance from daily snapshots."""
    db = next(get_db())
    try:
        snapshots = db.query(DailySnapshot).order_by(DailySnapshot.date.asc()).all()
        if not snapshots:
            return {"snapshots": [], "overall_return": None, "overall_return_pct": None}

        first_value = snapshots[0].total_value
        latest_value = snapshots[-1].total_value
        overall_return = latest_value - first_value
        overall_return_pct = (overall_return / first_value * 100) if first_value else 0

        return {
            "snapshots": [
                {
                    "date": str(s.date),
                    "total_value": s.total_value,
                    "cash_balance": s.cash_balance,
                    "buying_power": s.buying_power,
                }
                for s in snapshots
            ],
            "overall_return": round(overall_return, 2),
            "overall_return_pct": round(overall_return_pct, 2),
        }
    finally:
        db.close()
