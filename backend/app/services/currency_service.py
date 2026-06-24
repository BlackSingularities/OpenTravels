import json
import logging
from datetime import date, timedelta
from threading import Lock
from typing import List, Optional
from urllib.error import HTTPError, URLError
from urllib.request import urlopen

from ..config import settings


logger = logging.getLogger(__name__)


class CurrencyService:
    def __init__(self):
        self._rates: List[dict] = []
        self._lock = Lock()
        self._rates_path = settings.data_path / "data" / "exchange-rates.json"

    def load(self, rates: List[dict]) -> None:
        self._rates = sorted(rates, key=lambda r: r.get("date", "")[:10])

    @property
    def rates(self) -> List[dict]:
        return list(self._rates)

    def _find_rate(self, currency: str, expense_date: Optional[str] = None) -> Optional[float]:
        currency_upper = currency.upper()
        matching = [r for r in self._rates if r.get("currency", "").upper() == currency_upper]
        if not matching:
            return None

        if expense_date:
            date_key = expense_date[:10]
            before = [r for r in matching if r.get("date", "")[:10] <= date_key]
            if before:
                return float(before[-1]["rate"])
            return float(matching[0]["rate"])

        return float(matching[-1]["rate"])

    def _find_exact_rate(self, currency: str, expense_date: str) -> Optional[float]:
        currency_upper = currency.upper()
        date_key = expense_date[:10]
        for rate in self._rates:
            if rate.get("currency", "").upper() == currency_upper and rate.get("date", "")[:10] == date_key:
                return float(rate["rate"])
        return None

    def _fetch_nbp_rate(self, currency: str, expense_date: str) -> Optional[dict]:
        currency_upper = currency.upper()
        try:
            target = date.fromisoformat(expense_date[:10])
        except (TypeError, ValueError):
            return None
        if target > date.today():
            return None

        # NBP does not publish tables on weekends/holidays, so walk back to the
        # most recent published table for the requested historical date.
        for offset in range(0, 8):
            lookup_date = target - timedelta(days=offset)
            url = (
                "https://api.nbp.pl/api/exchangerates/rates/a/"
                f"{currency_upper}/{lookup_date.isoformat()}/?format=json"
            )
            try:
                with urlopen(url, timeout=4) as response:
                    payload = json.loads(response.read().decode("utf-8"))
            except HTTPError as exc:
                if exc.code == 404:
                    continue
                logger.warning("NBP rate fetch failed for %s %s: %s", currency_upper, lookup_date, exc)
                return None
            except (URLError, TimeoutError, ValueError) as exc:
                logger.warning("NBP rate fetch failed for %s %s: %s", currency_upper, lookup_date, exc)
                return None

            rates = payload.get("rates") or []
            if rates:
                rate = rates[0].get("mid")
                if rate is not None:
                    return {
                        "currency": currency_upper,
                        "date": expense_date[:10],
                        "rate": float(rate),
                    }

        return None

    def _save_rates(self) -> None:
        self._rates_path.parent.mkdir(parents=True, exist_ok=True)
        data = {"rates": self._rates}
        with open(self._rates_path, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)

    def _ensure_rate(self, currency: str, expense_date: Optional[str]) -> Optional[float]:
        if not expense_date:
            return self._find_rate(currency, None)

        exact_rate = self._find_exact_rate(currency, expense_date)
        if exact_rate is not None:
            return exact_rate

        with self._lock:
            exact_rate = self._find_exact_rate(currency, expense_date)
            if exact_rate is not None:
                return exact_rate

            fetched = self._fetch_nbp_rate(currency, expense_date)
            if fetched:
                self._rates = [
                    r for r in self._rates
                    if not (
                        r.get("currency", "").upper() == fetched["currency"]
                        and r.get("date", "")[:10] == fetched["date"]
                    )
                ]
                self._rates.append(fetched)
                self.load(self._rates)
                try:
                    self._save_rates()
                except OSError as exc:
                    logger.warning("Could not save exchange rates cache: %s", exc)
                return fetched["rate"]

            return self._find_rate(currency, expense_date)

    def convert_to_pln(self, amount: float, currency: str, expense_date: Optional[str] = None) -> float:
        if not currency or currency.upper() == "PLN":
            return amount

        rate = self._ensure_rate(currency, expense_date)
        if rate is None:
            return amount

        return round(amount * rate, 2)


currency_service = CurrencyService()
