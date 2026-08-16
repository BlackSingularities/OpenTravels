from datetime import date

from app.services.currency_service import CurrencyService
from app.services.derived_fields import compute_expense_item


def test_rate_is_fetched_once_then_reused_and_persisted(tmp_path, monkeypatch):
    cache_path = tmp_path / "exchange-rates.json"
    service = CurrencyService(cache_path)
    calls = []

    def fake_fetch(currency, requested_date):
        calls.append((currency, requested_date))
        return {
            "currency": currency,
            "date": requested_date,
            "requestedDate": requested_date,
            "effectiveDate": "2026-07-17",
            "rate": 3.625,
            "source": "NBP",
            "table": "A",
        }

    monkeypatch.setattr(service, "_fetch_nbp_rate", fake_fetch)

    first = service.convert(20, "usd", "2026-07-18")
    second = service.convert(20, "USD", "2026-07-18")

    assert first["amountPln"] == 72.5
    assert first["effectiveDate"] == "2026-07-17"
    assert second == first
    assert calls == [("USD", "2026-07-18")]
    assert cache_path.exists()

    reloaded = CurrencyService(cache_path)
    reloaded.load_from_disk()
    monkeypatch.setattr(reloaded, "_fetch_nbp_rate", lambda *_: (_ for _ in ()).throw(AssertionError("network call")))
    assert reloaded.convert(2, "USD", "2026-07-18")["amountPln"] == 7.25


def test_future_transaction_uses_latest_available_lookup_date(tmp_path, monkeypatch):
    service = CurrencyService(tmp_path / "rates.json")
    looked_up = []

    def fake_fetch(currency, requested_date):
        looked_up.append(requested_date)
        return {
            "currency": currency, "date": requested_date, "requestedDate": requested_date,
            "effectiveDate": requested_date, "rate": 4.0, "source": "NBP", "table": "A",
        }

    monkeypatch.setattr(service, "_fetch_nbp_rate", fake_fetch)
    conversion = service.convert(10, "EUR", "2999-01-01")

    assert looked_up == [date.today().isoformat()]
    assert conversion["transactionDate"] == "2999-01-01"
    assert conversion["amountPln"] == 40


def test_derived_expense_reuses_its_persisted_conversion(monkeypatch):
    item = {"price": 15, "currency": "USD", "date": "2026-02-02"}
    calls = []

    def fake_convert(amount, currency, transaction_date):
        calls.append((amount, currency, transaction_date))
        return {
            "inputAmount": amount, "currency": currency, "transactionDate": transaction_date,
            "rate": 4.0, "amountPln": 60.0, "requestedDate": transaction_date,
            "effectiveDate": transaction_date, "source": "NBP", "table": "A",
        }

    monkeypatch.setattr("app.services.derived_fields.currency_service.convert", fake_convert)
    compute_expense_item(item)
    compute_expense_item(item)

    assert item["pricePln"] == 60
    assert item["currencyConversion"]["rate"] == 4
    assert calls == [(15.0, "USD", "2026-02-02")]
