import json
import sqlite3
from pathlib import Path

from fastapi.testclient import TestClient


def test_create_update_delete_activity_expense_item(client: TestClient, admin_token: str):
    headers = {"Authorization": f"Bearer {admin_token}"}

    r = client.post("/api/editor/travels", json={"name": "Expense item test — activity"}, headers=headers)
    assert r.status_code == 200
    travel_id = r.json()["id"]

    r = client.post(
        f"/api/editor/travels/{travel_id}/expenses",
        json={"kind": "activity", "name": "Muzeum Narodowe", "category": "Muzeum",
              "date": "2026-02-01", "price": 30, "currency": "PLN"},
        headers=headers,
    )
    assert r.status_code == 200
    item_id = r.json()["id"]

    r = client.get(f"/api/travels/{travel_id}/expense-items", headers=headers)
    assert r.status_code == 200
    items = r.json()
    assert any(i["id"] == item_id and i["kind"] == "activity" for i in items)

    r = client.get(f"/api/travels/{travel_id}/timeline", headers=headers)
    timeline = r.json()
    assert any(e.get("id") == item_id and e["type"] == "activity" for e in timeline)

    r = client.get(f"/api/travels/{travel_id}/expenses", headers=headers)
    expenses = r.json()
    assert any(e["id"] == item_id and e["category"] == "Muzeum" for e in expenses)

    r = client.put(f"/api/editor/expenses/{item_id}", json={"price": 45}, headers=headers)
    assert r.status_code == 200

    r = client.get(f"/api/travels/{travel_id}/expense-items", headers=headers)
    updated = next(i for i in r.json() if i["id"] == item_id)
    assert float(updated["price"]) == 45
    assert updated["name"] == "Muzeum Narodowe"  # merge-preserve keeps untouched fields

    r = client.delete(f"/api/editor/expenses/{item_id}", headers=headers)
    assert r.status_code == 200

    r = client.get(f"/api/travels/{travel_id}/expense-items", headers=headers)
    assert not any(i["id"] == item_id for i in r.json())


def test_create_purchase_expense_item(client: TestClient, admin_token: str):
    headers = {"Authorization": f"Bearer {admin_token}"}

    r = client.post("/api/editor/travels", json={"name": "Expense item test — purchase"}, headers=headers)
    travel_id = r.json()["id"]

    r = client.post(
        f"/api/editor/travels/{travel_id}/expenses",
        json={"kind": "purchase", "name": "Magnes na lodówkę", "category": "Magnes",
              "date": "2026-02-02", "price": 15, "currency": "PLN", "shop": "Sklep z pamiątkami"},
        headers=headers,
    )
    assert r.status_code == 200
    item_id = r.json()["id"]

    r = client.get(f"/api/travels/{travel_id}/expense-items", headers=headers)
    item = next(i for i in r.json() if i["id"] == item_id)
    assert item["kind"] == "purchase"
    assert item["category"] == "Magnes"

    r = client.get(f"/api/expense-items", params={"kind": "purchase", "travel_id": travel_id}, headers=headers)
    assert r.status_code == 200
    assert any(i["id"] == item_id for i in r.json()["items"])


def test_foreign_expense_persists_pln_quote_and_reuses_it(client: TestClient, admin_token: str, monkeypatch):
    from app.services.currency_service import currency_service

    headers = {"Authorization": f"Bearer {admin_token}"}
    currency_service.load([{
        "currency": "USD", "date": "2026-02-03", "effectiveDate": "2026-02-03",
        "rate": 4.0, "source": "NBP", "table": "A",
    }])
    travel_id = client.post(
        "/api/editor/travels", json={"name": "Persisted currency test"}, headers=headers
    ).json()["id"]
    response = client.post(
        f"/api/editor/travels/{travel_id}/expenses",
        json={
            "kind": "purchase", "name": "Gift", "date": "2026-02-03", "price": 25, "currency": "usd",
            "pricePln": 1,
            "currencyConversion": {"inputAmount": 25, "currency": "USD", "transactionDate": "2026-02-03", "rate": 0.04, "amountPln": 1},
        },
        headers=headers,
    )
    assert response.status_code == 200
    item_id = response.json()["id"]

    item = next(i for i in client.get(f"/api/travels/{travel_id}/expense-items", headers=headers).json() if i["id"] == item_id)
    assert item["pricePln"] == 100
    assert item["currencyConversion"]["rate"] == 4
    assert item["currencyConversion"]["source"] == "NBP"

    monkeypatch.setattr(currency_service, "convert", lambda *_: (_ for _ in ()).throw(AssertionError("recalculated on read")))
    expenses = client.get(f"/api/travels/{travel_id}/expenses", headers=headers).json()
    aggregated = next(expense for expense in expenses if expense["id"] == item_id)
    assert aggregated["amountPln"] == 100


def test_merge_activities_purchases_migration_is_idempotent(tmp_path):
    import importlib.util

    db_path = tmp_path / "migration_test.db"
    conn = sqlite3.connect(str(db_path))
    conn.executescript("""
        CREATE TABLE users (id INTEGER PRIMARY KEY);
        CREATE TABLE travels (id TEXT, user_id INTEGER, data TEXT, PRIMARY KEY (id, user_id));
        CREATE TABLE souvenirs (id TEXT, user_id INTEGER, travel_id TEXT, data TEXT, PRIMARY KEY (id, user_id));
        CREATE TABLE expenses (id TEXT, user_id INTEGER, travel_id TEXT, data TEXT, PRIMARY KEY (id, user_id));
    """)
    conn.execute(
        "INSERT INTO souvenirs VALUES (?, ?, ?, ?)",
        ("sv1", 1, "trip1", json.dumps({"id": "sv1", "travelId": "trip1", "name": "Magnes", "type": "Magnes", "price": 10})),
    )
    conn.execute(
        "INSERT INTO travels VALUES (?, ?, ?)",
        ("trip1", 1, json.dumps({
            "id": "trip1", "name": "Trip",
            "timeline": [{"id": "act1", "type": "activity", "name": "Zwiedzanie", "date": "2026-01-01"}],
        })),
    )
    conn.commit()
    conn.close()

    mod_path = Path(__file__).parent.parent / "migrations" / "merge_activities_purchases.py"
    spec = importlib.util.spec_from_file_location("merge_activities_purchases", mod_path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)

    mod.run(str(db_path), apply=True)
    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    rows_first = conn.execute("SELECT * FROM expenses").fetchall()
    assert len(rows_first) == 2
    kinds = sorted(json.loads(r["data"])["kind"] for r in rows_first)
    assert kinds == ["activity", "purchase"]
    conn.close()

    mod.run(str(db_path), apply=True)
    conn = sqlite3.connect(str(db_path))
    rows_second = conn.execute("SELECT COUNT(*) FROM expenses").fetchone()[0]
    conn.close()
    assert rows_second == 2  # rerun is a no-op
