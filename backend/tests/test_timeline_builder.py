from app.services.timeline_builder import build_timeline


def test_purchases_appear_on_timeline_with_time():
    travel = {"id": "t1", "timeline": [], "accommodation": []}
    expense_items = [
        {"id": "s1", "travelId": "t1", "kind": "purchase", "name": "Zakupy w Biedronce", "category": "Jedzenie",
         "date": "2024-05-02", "time": "17:30", "price": 45, "currency": "PLN",
         "location": "Kraków", "shop": "Biedronka"},
    ]
    timeline = build_timeline(travel, [], [], [], expense_items)

    purchase = next(e for e in timeline if e["type"] == "purchase")
    assert purchase["name"] == "Zakupy w Biedronce"
    assert purchase["time"] == "17:30"
    assert purchase["date"] == "2024-05-02"
    assert purchase["category"] == "jedzenie"  # food purchases get the food bucket
    assert purchase["shop"] == "Biedronka"
    assert purchase["price"] == 45


def test_dateless_purchase_is_not_placed_on_timeline():
    travel = {"id": "t1", "timeline": [], "accommodation": []}
    expense_items = [{"id": "s2", "travelId": "t1", "kind": "purchase", "name": "Bez daty", "category": "Magnes", "price": 10}]
    timeline = build_timeline(travel, [], [], [], expense_items)
    assert not any(e["type"] == "purchase" for e in timeline)


def test_build_timeline_still_works_without_expense_items_arg():
    travel = {"id": "t1", "timeline": [], "accommodation": []}
    # Back-compat: the expense_items arg is optional (public share view omits it historically).
    assert build_timeline(travel, [], [], []) == []
