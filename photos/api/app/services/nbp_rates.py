"""Średnie kursy walut NBP (tabela A), cache w pamięci na bieżący dzień."""

import asyncio
import logging
from datetime import date, datetime, timezone

import httpx

logger = logging.getLogger(__name__)

NBP_TABLE_A_URL = "https://api.nbp.pl/api/exchangerates/tables/A/?format=json"
CODES = ("EUR", "DKK", "SEK")

_cache: dict | None = None
_cache_day: date | None = None
_lock = asyncio.Lock()


class RatesUnavailable(Exception):
    pass


async def _fetch() -> dict:
    async with httpx.AsyncClient(timeout=10) as client:
        resp = await client.get(NBP_TABLE_A_URL, headers={"Accept": "application/json"})
        resp.raise_for_status()
        table = resp.json()[0]
    rates = {r["code"]: float(r["mid"]) for r in table["rates"] if r["code"] in CODES}
    missing = [c for c in CODES if c not in rates]
    if missing:
        raise RatesUnavailable(f"Brak kursów w tabeli NBP: {', '.join(missing)}")
    return {
        "table_no": table["no"],
        "effective_date": table["effectiveDate"],
        **rates,
        "fetched_at": datetime.now(timezone.utc),
    }


async def get_rates(force: bool = False) -> dict:
    """Ostatnia opublikowana tabela A. Pobierana raz dziennie (i przy force=True).

    NBP publikuje tabelę w dni robocze ok. 12:00 — do tego czasu (i w weekendy)
    obowiązuje tabela z poprzedniego dnia roboczego, co jest poprawne dla „kursu na dziś”.
    """
    global _cache, _cache_day
    today = date.today()
    async with _lock:
        # Odśwież po południu, jeśli rano mieliśmy jeszcze wczorajszą tabelę.
        stale = (
            _cache is None
            or _cache_day != today
            or (
                _cache["effective_date"] != today.isoformat()
                and today.weekday() < 5
                and (datetime.now(timezone.utc) - _cache["fetched_at"]).total_seconds() > 1800
            )
        )
        if force or stale:
            try:
                _cache = await _fetch()
                _cache_day = today
            except Exception as exc:  # noqa: BLE001
                logger.warning("Nie udało się pobrać kursów NBP: %s", exc)
                if _cache is None:
                    raise RatesUnavailable("Nie udało się pobrać kursów NBP") from exc
        return _cache
