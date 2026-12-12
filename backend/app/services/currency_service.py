"""Historical currency conversion backed by the official NBP Web API.

Rates are cached on disk and every conversion returns the quote metadata needed
to persist the result on the domain object. Reading an expense therefore never
needs to call NBP again once ``pricePln`` and ``currencyConversion`` were saved.
"""
from __future__ import annotations

import json
import logging
import re
from datetime import date, timedelta
from pathlib import Path
from threading import Lock
from typing import List, Optional
from urllib.error import HTTPError, URLError
from urllib.request import urlopen

from ..config import settings
from ..instance import main_currency


logger = logging.getLogger(__name__)
_CURRENCY_CODE = re.compile(r"^[A-Z]{3}$")
_VERIFIED_SOURCES = {"NBP", "NBP-cache", "PLN"}


class CurrencyService:
    def __init__(self, rates_path: Optional[Path] = None):
        self._rates: List[dict] = []
        self._lock = Lock()
        self._rates_path = rates_path or settings.data_path / "data" / "exchange-rates.json"

    @staticmethod
    def _normalise_rate(rate: dict) -> Optional[dict]:
        try:
            currency = str(rate.get("currency") or "").upper().strip()
            requested_date = str(rate.get("date") or rate.get("requestedDate") or "")[:10]
            value = float(rate["rate"])
        except (KeyError, TypeError, ValueError):
            return None
        if not _CURRENCY_CODE.fullmatch(currency) or not requested_date or value <= 0:
            return None
        # The pre-existing cache was written exclusively by the former NBP
        # client, which did not yet persist source/table metadata.
        source = str(rate.get("source") or "NBP-cache")
        return {
            "currency": currency,
            "date": requested_date,
            "requestedDate": requested_date,
            "effectiveDate": str(rate.get("effectiveDate") or requested_date)[:10],
            "rate": value,
            "source": source,
            **({"table": str(rate["table"]).upper()} if rate.get("table") else {}),
        }

    def load(self, rates: List[dict]) -> None:
        normalised = [item for rate in rates if (item := self._normalise_rate(rate))]
        # Last entry wins for duplicate currency/date pairs. This lets a verified
        # NBP quote replace an older hand-maintained cache value.
        unique = {(r["currency"], r["date"]): r for r in normalised}
        self._rates = sorted(unique.values(), key=lambda r: (r["date"], r["currency"]))

    def load_from_disk(self) -> None:
        if not self._rates_path.exists():
            return
        try:
            with open(self._rates_path, "r", encoding="utf-8") as handle:
                self.load((json.load(handle) or {}).get("rates", []))
        except (OSError, TypeError, ValueError) as exc:
            logger.warning("Could not load exchange-rate cache: %s", exc)

    @property
    def rates(self) -> List[dict]:
        return [dict(rate) for rate in self._rates]

    def _find_exact_rate(self, currency: str, requested_date: str, *, verified_only: bool = False) -> Optional[dict]:
        currency_upper = currency.upper()
        date_key = requested_date[:10]
        for rate in reversed(self._rates):
            if rate["currency"] != currency_upper or rate["date"] != date_key:
                continue
            if verified_only and rate.get("source") not in _VERIFIED_SOURCES:
                continue
            return dict(rate)
        return None

    def _find_cached_fallback(self, currency: str, requested_date: str) -> Optional[dict]:
        currency_upper = currency.upper()
        matching = [r for r in self._rates if r["currency"] == currency_upper and r["date"] <= requested_date]
        if not matching:
            return None
        verified = [r for r in matching if r.get("source") in _VERIFIED_SOURCES]
        return dict((verified or matching)[-1])

    @staticmethod
    def _target_date(expense_date: Optional[str]) -> date:
        if expense_date:
            try:
                parsed = date.fromisoformat(str(expense_date)[:10])
                return min(parsed, date.today())
            except (TypeError, ValueError):
                pass
        return date.today()

    def _fetch_nbp_rate(self, currency: str, requested_date: str) -> Optional[dict]:
        """Fetch table A or B, walking back over weekends and Polish holidays."""
        currency_upper = currency.upper()
        target = date.fromisoformat(requested_date)
        for offset in range(0, 11):
            lookup_date = target - timedelta(days=offset)
            for table in ("a", "b"):
                url = (
                    "https://api.nbp.pl/api/exchangerates/rates/"
                    f"{table}/{currency_upper}/{lookup_date.isoformat()}/?format=json"
                )
                try:
                    with urlopen(url, timeout=5) as response:
                        payload = json.loads(response.read().decode("utf-8"))
                except HTTPError as exc:
                    if exc.code == 404:
                        continue
                    logger.warning("NBP rate fetch failed for %s %s: %s", currency_upper, lookup_date, exc)
                    return None
                except (URLError, TimeoutError, OSError, ValueError) as exc:
                    logger.warning("NBP rate fetch failed for %s %s: %s", currency_upper, lookup_date, exc)
                    return None

                rates = payload.get("rates") or []
                if not rates or rates[0].get("mid") is None:
                    continue
                quote = rates[0]
                return {
                    "currency": currency_upper,
                    "date": requested_date,
                    "requestedDate": requested_date,
                    "effectiveDate": str(quote.get("effectiveDate") or lookup_date.isoformat())[:10],
                    "rate": float(quote["mid"]),
                    "source": "NBP",
                    "table": str(payload.get("table") or table).upper(),
                }
        return None

    def _save_rates(self) -> None:
        self._rates_path.parent.mkdir(parents=True, exist_ok=True)
        with open(self._rates_path, "w", encoding="utf-8") as handle:
            json.dump({"rates": self._rates}, handle, ensure_ascii=False, indent=2)

    def get_rate(self, currency: str, expense_date: Optional[str] = None) -> Optional[dict]:
        currency_upper = str(currency or "PLN").upper().strip()
        if currency_upper == "PLN":
            transaction_date = str(expense_date or "")[:10] or None
            return {
                "currency": "PLN",
                "date": transaction_date,
                "requestedDate": transaction_date,
                "effectiveDate": transaction_date,
                "rate": 1.0,
                "source": "PLN",
            }
        if not _CURRENCY_CODE.fullmatch(currency_upper):
            logger.warning("Unsupported currency code: %r", currency)
            return None

        requested_date = self._target_date(expense_date).isoformat()
        exact = self._find_exact_rate(currency_upper, requested_date, verified_only=True)
        if exact:
            return exact

        with self._lock:
            exact = self._find_exact_rate(currency_upper, requested_date, verified_only=True)
            if exact:
                return exact
            fetched = self._fetch_nbp_rate(currency_upper, requested_date)
            if fetched:
                self._rates = [
                    rate for rate in self._rates
                    if not (rate["currency"] == currency_upper and rate["date"] == requested_date)
                ]
                self._rates.append(fetched)
                self.load(self._rates)
                try:
                    self._save_rates()
                except OSError as exc:
                    logger.warning("Could not save exchange-rate cache: %s", exc)
                return dict(fetched)

        # Offline degradation: use the closest cached quote instead of making up
        # a 1:1 conversion. The quote metadata remains explicit about its source.
        return self._find_exact_rate(currency_upper, requested_date) or self._find_cached_fallback(
            currency_upper, requested_date
        )

    def convert(self, amount: float, currency: str, expense_date: Optional[str] = None) -> Optional[dict]:
        """Amount in the installation's main currency. NBP quotes everything in PLN,
        so another main currency is a cross rate of two quotes from the same day."""
        try:
            numeric_amount = float(amount)
        except (TypeError, ValueError):
            return None
        base = main_currency()
        currency_upper = str(currency or base).upper().strip()
        transaction_date = str(expense_date or "")[:10] or None
        if currency_upper == base:
            quote = {"rate": 1.0, "requestedDate": transaction_date, "effectiveDate": transaction_date, "source": base}
            rate = 1.0
        else:
            quote = self.get_rate(currency_upper, expense_date)
            base_quote = self.get_rate(base, expense_date)
            if quote is None or base_quote is None or not base_quote.get("rate"):
                return None
            rate = float(quote["rate"]) / float(base_quote["rate"])
        return {
            "inputAmount": numeric_amount,
            "currency": currency_upper,
            "base": base,
            "transactionDate": transaction_date,
            "rate": round(rate, 6),
            "amountPln": round(numeric_amount * rate, 2),
            "requestedDate": quote.get("requestedDate"),
            "effectiveDate": quote.get("effectiveDate"),
            "source": quote.get("source"),
            **({"table": quote["table"]} if quote.get("table") else {}),
        }

    def convert_to_pln(self, amount: float, currency: str, expense_date: Optional[str] = None) -> float:
        """Amount in the main currency (the name is from when it was always PLN)."""
        conversion = self.convert(amount, currency, expense_date)
        if conversion is None:
            logger.warning("No exchange rate for %s on %s", currency, expense_date)
            return float(amount)
        return float(conversion["amountPln"])


currency_service = CurrencyService()
