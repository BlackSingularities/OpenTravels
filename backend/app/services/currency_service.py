from typing import Optional, List
from datetime import date


class CurrencyService:
    def __init__(self):
        self._rates: List[dict] = []

    def load(self, rates: List[dict]) -> None:
        self._rates = sorted(rates, key=lambda r: r.get("date", ""))

    def convert_to_pln(self, amount: float, currency: str, expense_date: Optional[str] = None) -> float:
        if currency == "PLN":
            return amount
        if not self._rates:
            return amount

        currency_upper = currency.upper()
        matching = [r for r in self._rates if r.get("currency", "").upper() == currency_upper]
        if not matching:
            return amount

        if expense_date:
            before = [r for r in matching if r.get("date", "") <= expense_date]
            if before:
                rate = before[-1]["rate"]
            else:
                rate = matching[0]["rate"]
        else:
            rate = matching[-1]["rate"]

        return round(amount * rate, 2)


currency_service = CurrencyService()
