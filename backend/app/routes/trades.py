from datetime import datetime
from fastapi import APIRouter, HTTPException
from sqlalchemy.orm import Session
from app.webull_client import get_trade_client
from app.models import get_db, TradeRecord, ClosedTrade

router = APIRouter(prefix="/api/trades", tags=["trades"])


@router.get("/detail/{account_id}/{order_id}")
def get_order_detail(account_id: str, order_id: str):
    """Test endpoint: fetch order detail trying different param approaches."""
    try:
        trade_client = get_trade_client()
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))

    # Try 1: SDK method (sends as client_order_id)
    res1 = trade_client.order_v3.get_order_detail(account_id, order_id)
    result1 = res1.json() if res1.status_code == 200 else {"error": res1.status_code}

    # Try 2: Direct API call with order_id as param
    from webull.core.request import ApiRequest
    api_client = trade_client.order_v3.client

    class OrderDetailByOrderId(ApiRequest):
        def __init__(self):
            ApiRequest.__init__(self, "/openapi/trade/order/detail", version='v2', method="GET", query_params={})

    req = OrderDetailByOrderId()
    req.add_query_param("account_id", account_id)
    req.add_query_param("order_id", order_id)
    try:
        res2 = api_client.get_response(req)
        result2 = res2.json() if res2.status_code == 200 else {"error": res2.status_code, "body": res2.text}
    except Exception as e:
        result2 = {"error": str(e)}

    return {
        "using_client_order_id": result1,
        "using_order_id": result2,
    }


@router.get("/history/{account_id}")
def get_order_history(account_id: str):
    """Fetch order history from Webull and return it."""
    try:
        trade_client = get_trade_client()
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))
    res = trade_client.order_v3.get_order_history(account_id)
    if res.status_code == 200:
        return res.json()
    raise HTTPException(status_code=res.status_code, detail=res.text)


@router.post("/sync/{account_id}")
def sync_trades(account_id: str):
    """Sync order history from Webull into local database."""
    try:
        trade_client = get_trade_client()
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))

    # Fetch all pages (max 100 per page, paginate with last_client_order_id)
    all_groups = []
    last_order_id = None
    max_pages = 10  # Safety limit

    for _ in range(max_pages):
        res = trade_client.order_v3.get_order_history(
            account_id,
            page_size=100,
            last_client_order_id=last_order_id,
        )
        if res.status_code != 200:
            raise HTTPException(status_code=res.status_code, detail=res.text)

        page_data = res.json()
        if not page_data or not isinstance(page_data, list):
            break

        all_groups.extend(page_data)

        # Get last order_id for pagination
        last_group = page_data[-1]
        orders_in_last = last_group.get("orders", [])
        if orders_in_last:
            last_order_id = orders_in_last[-1].get("order_id") or orders_in_last[-1].get("client_order_id")

        # If we got fewer than 100 groups, we've reached the end
        if len(page_data) < 100:
            break

    combo_groups = all_groups

    db = next(get_db())
    new_count = 0
    seen_ids: set[str] = set()
    try:
        for group in combo_groups:
            orders = group.get("orders", [])
            for order in orders:
                # Use order_id as unique key (client_order_id is often "NONE_CLIENT_ORDER_ID")
                order_id = order.get("order_id") or order.get("client_order_id") or ""
                if not order_id or order_id == "NONE_CLIENT_ORDER_ID" and not order.get("order_id"):
                    continue
                if order_id in seen_ids:
                    continue
                seen_ids.add(order_id)

                # Skip if already synced
                existing = db.query(TradeRecord).filter(TradeRecord.order_id == order_id).first()
                if existing:
                    existing.status = order.get("status", existing.status)
                    fp = order.get("filled_price")
                    if fp and float(fp) > 0:
                        existing.filled_price = float(fp)
                    continue

                # Parse filled time
                filled_at = None
                filled_time_at = order.get("filled_time_at")
                if filled_time_at:
                    try:
                        filled_at = datetime.fromisoformat(filled_time_at.replace("Z", "+00:00"))
                    except (ValueError, TypeError):
                        pass

                # Extract options leg info (if available in response)
                option_type = None
                strike_price = None
                option_expire_date = None
                option_strategy = None
                legs = order.get("legs", [])
                if legs:
                    leg = legs[0]
                    option_type = leg.get("option_type")
                    strike_price = float(leg.get("strike_price", 0) or 0) or None
                    option_expire_date = leg.get("option_expire_date")
                    option_strategy = leg.get("option_strategy")

                filled_qty = float(order.get("filled_quantity") or 0)
                filled_price = float(order.get("filled_price") or 0)

                # Skip unfilled orders
                if filled_qty == 0 or filled_price == 0:
                    continue

                record = TradeRecord(
                    order_id=order_id,
                    symbol=order.get("symbol", ""),
                    instrument_type=order.get("instrument_type", "OPTION"),  # Default to OPTION
                    side=order.get("side", ""),
                    position_intent=order.get("position_intent", ""),
                    quantity=filled_qty,
                    filled_price=filled_price,
                    total_amount=float(order.get("total_quantity", 0) or 0),
                    status=order.get("status", ""),
                    filled_at=filled_at,
                    option_type=option_type,
                    strike_price=strike_price,
                    option_expire_date=option_expire_date,
                    option_strategy=option_strategy,
                )
                db.add(record)
                new_count += 1

        db.commit()
        _match_closed_trades(db)
        return {"message": f"Synced {new_count} new trades", "total_orders": sum(len(g.get("orders", [])) for g in combo_groups)}
    finally:
        db.close()


def _match_closed_trades(db: Session):
    """Match BUY/SELL pairs using FIFO with proper quantity handling."""
    # Skip if already have matched trades (avoid re-matching on every sync)
    # Delete all existing closed trades and re-match from scratch
    db.query(ClosedTrade).delete()

    # Get all filled trades ordered by time
    filled_trades = (
        db.query(TradeRecord)
        .filter(TradeRecord.status.in_(["FILLED", "filled", "PARTIAL_FILLED"]))
        .filter(TradeRecord.filled_price > 0)
        .order_by(TradeRecord.filled_at.asc())
        .all()
    )

    # Separate into buys and sells by symbol, tracking remaining qty
    buys_by_symbol: dict[str, list[dict]] = {}
    sells_by_symbol: dict[str, list[dict]] = {}

    for t in filled_trades:
        entry = {
            "record": t,
            "remaining_qty": t.quantity,
        }
        if t.side == "BUY":
            buys_by_symbol.setdefault(t.symbol, []).append(entry)
        elif t.side in ("SELL", "SHORT"):
            sells_by_symbol.setdefault(t.symbol, []).append(entry)

    # FIFO matching: each sell consumes buys until fully matched
    for symbol, sells in sells_by_symbol.items():
        buys = buys_by_symbol.get(symbol, [])
        if not buys:
            continue

        buy_idx = 0
        for sell_entry in sells:
            sell = sell_entry["record"]
            sell_remaining = sell_entry["remaining_qty"]

            while sell_remaining > 0 and buy_idx < len(buys):
                buy_entry = buys[buy_idx]
                buy = buy_entry["record"]
                buy_remaining = buy_entry["remaining_qty"]

                if buy_remaining <= 0:
                    buy_idx += 1
                    continue

                # Match the smaller of the two remaining quantities
                match_qty = min(buy_remaining, sell_remaining)

                entry_price = buy.filled_price
                exit_price = sell.filled_price

                # Options P&L: (exit - entry) * qty * 100 (contract multiplier)
                multiplier = 100
                pnl = (exit_price - entry_price) * match_qty * multiplier
                pnl_pct = ((exit_price - entry_price) / entry_price * 100) if entry_price else 0

                closed = ClosedTrade(
                    symbol=symbol,
                    instrument_type=buy.instrument_type or "OPTION",
                    quantity=match_qty,
                    entry_price=entry_price,
                    exit_price=exit_price,
                    realized_pnl=round(pnl, 2),
                    realized_pnl_pct=round(pnl_pct, 2),
                    opened_at=buy.filled_at,
                    closed_at=sell.filled_at,
                    option_type=buy.option_type,
                    strike_price=buy.strike_price,
                    option_expire_date=buy.option_expire_date,
                    position_intent_open=buy.position_intent or None,
                    position_intent_close=sell.position_intent or None,
                )
                db.add(closed)

                # Reduce remaining quantities
                buy_entry["remaining_qty"] -= match_qty
                sell_remaining -= match_qty

                # Move to next buy if exhausted
                if buy_entry["remaining_qty"] <= 0:
                    buy_idx += 1

    db.commit()


@router.get("/closed")
def get_closed_trades():
    """Get all closed trades with realized P&L."""
    db = next(get_db())
    try:
        trades = db.query(ClosedTrade).order_by(ClosedTrade.closed_at.desc()).all()
        return [
            {
                "id": t.id,
                "symbol": t.symbol,
                "instrument_type": t.instrument_type,
                "quantity": t.quantity,
                "entry_price": t.entry_price,
                "exit_price": t.exit_price,
                "realized_pnl": t.realized_pnl,
                "realized_pnl_pct": t.realized_pnl_pct,
                "opened_at": (t.opened_at.isoformat() + "Z") if t.opened_at else None,
                "closed_at": (t.closed_at.isoformat() + "Z") if t.closed_at else None,
                "option_type": t.option_type,
                "strike_price": t.strike_price,
                "option_expire_date": t.option_expire_date,
                "position_intent_open": t.position_intent_open,
                "position_intent_close": t.position_intent_close,
            }
            for t in trades
        ]
    finally:
        db.close()


@router.get("/summary")
def get_trade_summary():
    """Get overall trade performance summary."""
    db = next(get_db())
    try:
        trades = db.query(ClosedTrade).all()
        if not trades:
            return {
                "total_trades": 0,
                "winning_trades": 0,
                "losing_trades": 0,
                "total_realized_pnl": 0,
                "win_rate": 0,
            }

        winning = [t for t in trades if t.realized_pnl > 0]
        losing = [t for t in trades if t.realized_pnl < 0]
        total_pnl = sum(t.realized_pnl for t in trades)

        return {
            "total_trades": len(trades),
            "winning_trades": len(winning),
            "losing_trades": len(losing),
            "total_realized_pnl": round(total_pnl, 2),
            "win_rate": round(len(winning) / len(trades) * 100, 1) if trades else 0,
        }
    finally:
        db.close()
