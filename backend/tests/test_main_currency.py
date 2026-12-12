"""Another main currency: amounts are cross rates of two NBP quotes from the same day."""
from app import instance
from app.services.currency_service import CurrencyService
from app.services.derived_fields import compute_money_fields


def _service(monkeypatch, rates):
    svc = CurrencyService()
    monkeypatch.setattr(svc, "get_rate", lambda code, day=None: {"rate": rates[code], "source": "NBP",
                                                                  "requestedDate": day, "effectiveDate": day})
    return svc


def test_pln_installation_keeps_old_numbers(monkeypatch):
    monkeypatch.setattr("app.services.currency_service.main_currency", lambda: "PLN")
    out = _service(monkeypatch, {"EUR": 4.3, "PLN": 1.0}).convert(10, "EUR", "2026-05-01")
    assert out["amountPln"] == 43.0 and out["base"] == "PLN"


def test_euro_installation_uses_cross_rate(monkeypatch):
    monkeypatch.setattr("app.services.currency_service.main_currency", lambda: "EUR")
    svc = _service(monkeypatch, {"EUR": 4.0, "USD": 3.6, "PLN": 1.0})
    assert svc.convert(100, "USD", "2026-05-01")["amountPln"] == 90.0
    assert svc.convert(100, "EUR", "2026-05-01")["amountPln"] == 100.0
    assert svc.convert(40, "PLN", "2026-05-01")["amountPln"] == 10.0


def test_changing_main_currency_invalidates_saved_conversions(monkeypatch):
    saved = {"inputAmount": 10.0, "currency": "EUR", "transactionDate": "2026-05-01", "rate": 4.3, "amountPln": 43.0}
    record = {"price": 10, "currency": "EUR", "date": "2026-05-01", "pricePln": 43.0, "currencyConversion": saved}
    monkeypatch.setattr("app.services.derived_fields.main_currency", lambda: "PLN")
    assert compute_money_fields("expenses", dict(record))["pricePln"] == 43.0
    monkeypatch.setattr("app.services.derived_fields.main_currency", lambda: "EUR")
    monkeypatch.setattr("app.services.derived_fields.currency_service.convert",
                        lambda amount, code, day: {**saved, "base": "EUR", "rate": 1.0, "amountPln": 10.0})
    assert compute_money_fields("expenses", dict(record))["pricePln"] == 10.0


def test_currency_setting_is_a_code():
    assert instance._clean("currency", "eur") == "EUR"
    try:
        instance._clean("currency", "euro")
    except instance.InstanceError:
        return
    raise AssertionError("accepted a name instead of a code")
