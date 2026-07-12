from datetime import datetime, date
from sqlalchemy import create_engine, Column, String, Float, DateTime, Date, Integer
from sqlalchemy.orm import declarative_base, sessionmaker

DATABASE_URL = "sqlite:///./vikatrade.db"

engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False})
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


class DailySnapshot(Base):
    __tablename__ = "daily_snapshots"

    id = Column(Integer, primary_key=True, autoincrement=True)
    date = Column(Date, unique=True, nullable=False)
    total_value = Column(Float, nullable=False)
    cash_balance = Column(Float)
    buying_power = Column(Float)
    created_at = Column(DateTime, default=datetime.utcnow)


class TradeRecord(Base):
    __tablename__ = "trade_records"

    id = Column(Integer, primary_key=True, autoincrement=True)
    order_id = Column(String, unique=True, nullable=False)
    symbol = Column(String, nullable=False)
    instrument_type = Column(String)
    side = Column(String, nullable=False)  # BUY or SELL
    position_intent = Column(String)  # BUY_TO_OPEN, SELL_TO_CLOSE, etc.
    quantity = Column(Float, nullable=False)
    filled_price = Column(Float)
    total_amount = Column(Float)
    status = Column(String)
    filled_at = Column(DateTime)
    # Options-specific fields
    option_type = Column(String)  # CALL or PUT
    strike_price = Column(Float)
    option_expire_date = Column(String)
    option_strategy = Column(String)
    created_at = Column(DateTime, default=datetime.utcnow)


class ClosedTrade(Base):
    """Matched open/close pairs representing a completed trade."""
    __tablename__ = "closed_trades"

    id = Column(Integer, primary_key=True, autoincrement=True)
    symbol = Column(String, nullable=False)
    instrument_type = Column(String)
    quantity = Column(Float, nullable=False)
    entry_price = Column(Float, nullable=False)
    exit_price = Column(Float, nullable=False)
    realized_pnl = Column(Float, nullable=False)
    realized_pnl_pct = Column(Float, nullable=False)
    opened_at = Column(DateTime)
    closed_at = Column(DateTime)
    # Options-specific fields
    option_type = Column(String)
    strike_price = Column(Float)
    option_expire_date = Column(String)
    position_intent_open = Column(String)  # e.g. BUY_TO_OPEN
    position_intent_close = Column(String)  # e.g. SELL_TO_CLOSE
    created_at = Column(DateTime, default=datetime.utcnow)


# Create tables
Base.metadata.create_all(bind=engine)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
