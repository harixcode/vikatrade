import logging
from webull.core.client import ApiClient
from webull.trade.trade_client import TradeClient
from app.config import settings

logger = logging.getLogger(__name__)

_trade_client: TradeClient | None = None
_init_error: str | None = None


def get_api_client() -> ApiClient:
    # Webull's SSL cert chain uses a CA not in Python's trust store.
    # Disable verification for now — both UAT and prod are affected.
    client = ApiClient(settings.app_key, settings.app_secret, settings.region_id, verify=False)
    client.add_endpoint(settings.region_id, settings.api_endpoint)
    return client


def get_trade_client() -> TradeClient:
    global _trade_client, _init_error

    if _trade_client is not None:
        return _trade_client

    try:
        api_client = get_api_client()
        _trade_client = TradeClient(api_client)
        _init_error = None
        return _trade_client
    except Exception as e:
        _init_error = f"Failed to initialize Webull client: {e}"
        logger.error(_init_error)
        raise RuntimeError(_init_error)


def reset_client():
    """Reset the client (call after changing credentials)."""
    global _trade_client, _init_error
    _trade_client = None
    _init_error = None
