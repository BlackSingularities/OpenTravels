from app.services.expense_aggregator import build_all_expenses


def _expense_names(expenses):
    return {e["name"] for e in expenses}


def test_dateless_food_purchase_still_appears_in_expenses():
    """Grocery/food purchases logged without a date must not be dropped from the
    expenses list (the purchases editor makes the date optional)."""
    expense_items = [
        {"id": "s1", "travelId": "t1", "kind": "purchase", "name": "Zakupy spożywcze", "category": "Jedzenie",
         "price": 45, "currency": "PLN"},  # no date on purpose
    ]
    expenses = build_all_expenses([], [], [], [], expense_items)

    assert "Zakupy spożywcze" in _expense_names(expenses)
    food = next(e for e in expenses if e["name"] == "Zakupy spożywcze")
    assert food["category"] == "jedzenie"  # food purchases land in the food bucket
    assert food["amount"] == 45
    assert food["amountPln"] == 45  # PLN needs no conversion even without a date


def test_non_food_purchase_stays_under_shopping():
    expense_items = [
        {"id": "s2", "travelId": "t1", "kind": "purchase", "name": "Magnes", "category": "Magnes",
         "price": 10, "currency": "PLN", "date": "2024-05-01"},
    ]
    expenses = build_all_expenses([], [], [], [], expense_items)
    magnet = next(e for e in expenses if e["name"] == "Magnes")
    assert magnet["category"] == "zakupy"


def test_purchase_without_price_is_still_skipped():
    expense_items = [
        {"id": "s3", "travelId": "t1", "kind": "purchase", "name": "Bez ceny", "category": "Jedzenie", "price": 0},
    ]
    expenses = build_all_expenses([], [], [], [], expense_items)
    assert "Bez ceny" not in _expense_names(expenses)


def test_purchase_media_paths_survive_expense_aggregation():
    expense_items = [
        {
            "id": "s4", "travelId": "t1", "kind": "purchase", "name": "Pamiątka",
            "category": "Magnes", "price": 12, "currency": "PLN",
            "imagePath": "/api/images/full.jpg?expires=1&sig=test",
            "thumbnailPath": "/api/images/thumb.webp?expires=1&sig=test",
        },
    ]

    expense = build_all_expenses([], [], [], [], expense_items)[0]

    assert expense["imagePath"].startswith("/api/images/full.jpg")
    assert expense["thumbnailPath"].startswith("/api/images/thumb.webp")
